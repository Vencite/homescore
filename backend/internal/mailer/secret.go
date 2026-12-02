package mailer

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"errors"
	"io"
	"os"
	"path/filepath"
)

func key(path string) (cipher.AEAD, error) {
	if path == "" {
		return nil, errors.New("SMTP key path unavailable")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Mode().Perm() != 0600 {
		return nil, errors.New("invalid SMTP key permissions")
	}
	bytes, err := io.ReadAll(io.LimitReader(f, 33))
	if err != nil {
		return nil, err
	}
	if len(bytes) != 32 {
		return nil, errors.New("invalid SMTP key length")
	}
	block, err := aes.NewCipher(bytes)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCMWithRandomNonce(block)
}

func Encrypt(path, password string) ([]byte, error) {
	aead, err := key(path)
	if path != "" && errors.Is(err, os.ErrNotExist) {
		file, createErr := os.CreateTemp(filepath.Dir(path), ".smtp-key-*")
		if createErr != nil {
			return nil, createErr
		}
		defer os.Remove(file.Name())
		var bytes [32]byte
		rand.Read(bytes[:])
		_, writeErr := file.Write(bytes[:])
		if err := errors.Join(writeErr, file.Sync(), file.Close()); err != nil {
			return nil, err
		}
		if err := os.Link(file.Name(), path); err != nil && !errors.Is(err, os.ErrExist) {
			return nil, err
		}
		aead, err = key(path)
	}
	if err != nil {
		return nil, err
	}
	return aead.Seal(nil, nil, []byte(password), nil), nil
}

func Decrypt(path string, secret []byte) (string, error) {
	if len(secret) == 0 {
		return "", nil
	}
	aead, err := key(path)
	if err != nil {
		return "", err
	}
	bytes, err := aead.Open(nil, nil, secret, nil)
	return string(bytes), err
}
