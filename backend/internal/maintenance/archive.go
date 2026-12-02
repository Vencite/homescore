package maintenance

import (
	"archive/zip"
	"bufio"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"

	"homescore/internal/database"
)

const restoreInstructions = "README.txt"
const maxArchive = maxSnapshot + 2*mib

var restoreStagePattern = regexp.MustCompile(`^\.homescore-restore-[0-9]+$`)

func writeZIP(output io.Writer, directory string, file *os.File) error {
	writer := zip.NewWriter(output)
	for _, entry := range []struct {
		name  string
		write func(io.Writer) error
	}{
		{snapshot, func(dst io.Writer) error {
			_, err := io.Copy(dst, file)
			return err
		}},
		{manifest, func(dst io.Writer) error {
			source, err := openRegular(filepath.Join(directory, manifest))
			if err != nil {
				return err
			}
			defer source.Close()
			_, err = io.Copy(dst, source)
			return err
		}},
		{restoreInstructions, func(dst io.Writer) error {
			_, err := io.WriteString(dst, "HomeScore: zatrzymaj zapisy i użyj pustego wolumenu.\n"+
				"Uruchom homescore restore PLIK.zip lub homescore restore - z ZIP-em na stdin.\n"+
				"Polecenie weryfikuje manifest i SHA-256 oraz unieważnia sesje, tokeny API i linki do resetu hasła.\n"+
				"Archiwum pomija lokalny klucz SMTP. Zachowaj go oddzielnie.\n"+
				"Archiwum zawiera prywatne dane i nie jest szyfrowane.\n")
			return err
		}},
	} {
		header := &zip.FileHeader{Name: entry.name, Method: zip.Store}
		header.SetMode(0600)
		dst, err := writer.CreateHeader(header)
		if err != nil {
			return err
		}
		if err := entry.write(dst); err != nil {
			return err
		}
	}
	return writer.Close()
}

func (s *Service) Restore(ctx context.Context, source string) error {
	return s.WithLock(true, func() error {
		err := database.RestoreInput(ctx, s.Database, func(staging, target string) error {
			dir := filepath.Dir(staging)
			entries, err := os.ReadDir(dir)
			if err != nil {
				return err
			}
			for _, entry := range entries {
				if entry.IsDir() && entry.Name() != filepath.Base(staging) && restoreStagePattern.MatchString(entry.Name()) {
					if err := os.RemoveAll(filepath.Join(dir, entry.Name())); err != nil {
						return err
					}
				}
			}
			return unpack(ctx, source, staging, target)
		})
		id := NewID()
		if err != nil {
			s.Record("error", "restore", id, "Odtwarzanie nie powiodło się.")
		} else {
			s.Record("info", "restore", id, "Odtworzono bazę i unieważniono sesje oraz tokeny.")
		}
		return err
	})
}

func unpack(ctx context.Context, source, staging, target string) error {
	if source != "-" {
		file, err := os.OpenFile(source, os.O_RDONLY|syscall.O_NONBLOCK, 0)
		if err != nil {
			return err
		}
		defer file.Close()
		info, err := file.Stat()
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() {
			return errors.New("restore requires a regular file")
		}
		prefix := make([]byte, 4)
		if _, err := file.ReadAt(prefix, 0); err != nil {
			return err
		}
		if strings.HasPrefix(string(prefix), "PK") {
			return unpackZIP(ctx, file, info.Size(), target)
		}
		return limitedCopy(target, contextReader{ctx, file}, maxSnapshot, "")
	}
	input := bufio.NewReader(os.Stdin)
	prefix, err := input.Peek(4)
	if err != nil {
		return err
	}
	if !strings.HasPrefix(string(prefix), "PK") {
		return limitedCopy(target, contextReader{ctx, input}, maxSnapshot, "")
	}
	archive := filepath.Join(staging, "input.zip")
	if err := limitedCopy(archive, contextReader{ctx, input}, maxArchive, ""); err != nil {
		return err
	}
	file, err := openRegular(archive)
	if err != nil {
		return err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return err
	}
	return unpackZIP(ctx, file, info.Size(), target)
}

func limitedCopy(path string, source io.Reader, limit int64, expectedHash string) error {
	file, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	reader := &io.LimitedReader{R: source, N: limit + 1}
	input := io.TeeReader(reader, file)
	digest, err := checksum(input)
	if err := errors.Join(err, file.Close()); err != nil {
		return err
	}
	if reader.N == 0 || (expectedHash != "" && (reader.N != 1 || expectedHash != digest)) {
		return errors.New("archive entry exceeds its size limit or fails SHA-256 verification")
	}
	return nil
}

func unpackZIP(ctx context.Context, file io.ReaderAt, size int64, target string) error {
	if size <= 0 || size > maxArchive {
		return errors.New("backup ZIP exceeds size limit")
	}
	reader, err := zip.NewReader(file, size)
	if err != nil {
		return err
	}
	entries := make(map[string]*zip.File)
	limits := map[string]uint64{snapshot: maxSnapshot, manifest: maxJSON, restoreInstructions: 16 << 10}
	for _, entry := range reader.File {
		limit, allowed := limits[entry.Name]
		if !allowed || !entry.Mode().IsRegular() || entries[entry.Name] != nil || entry.UncompressedSize64 > limit {
			return errors.New("invalid or unexpected backup ZIP entry")
		}
		entries[entry.Name] = entry
	}
	if len(entries) != len(limits) {
		return errors.New("incomplete backup ZIP")
	}
	instructions, err := entries[restoreInstructions].Open()
	if err != nil {
		return err
	}
	_, err = io.Copy(io.Discard, io.LimitReader(instructions, int64(limits[restoreInstructions])+1))
	if err := errors.Join(err, instructions.Close()); err != nil {
		return err
	}
	metadata, err := entries[manifest].Open()
	if err != nil {
		return err
	}
	var info Manifest
	if err := errors.Join(decodeJSON(metadata, &info), metadata.Close()); err != nil {
		return err
	}
	if !info.valid() || entries[snapshot].UncompressedSize64 != uint64(info.Bytes) {
		return errors.New("invalid backup manifest")
	}
	db, err := entries[snapshot].Open()
	if err != nil {
		return err
	}
	if err := errors.Join(limitedCopy(target, contextReader{ctx, db}, info.Bytes, info.SHA256), db.Close()); err != nil {
		return err
	}
	schema, err := database.SnapshotSchema(ctx, target)
	if err != nil {
		return err
	}
	if info.Schema != schema {
		return errors.New("backup manifest schema does not match the database")
	}
	return nil
}
