export function AccountFields() {
  return (
    <>
      <label className="field">
        Imię
        <input autoComplete="name" name="name" required maxLength={120} />
      </label>
      <label className="field">
        Email
        <input autoComplete="email" name="email" type="email" required maxLength={254} />
      </label>
      <label className="field">
        Hasło (minimum 12 znaków)
        <input autoComplete="new-password" name="password" type="password" required minLength={12} />
      </label>
    </>
  )
}
