/** Shown under the account heading when the same GitHub account (numeric id) has appeared under other logins. */
export function IdentityNote({ formerLogins }: { formerLogins: string[] }) {
  if (formerLogins.length === 0) return null;
  return (
    <p className="mt-1 text-sm text-muted-foreground">
      formerly{" "}
      {formerLogins.map((login, i) => (
        <span key={login}>
          {i > 0 && ", "}
          <a href={`/u/${login}`} className="underline">
            @{login}
          </a>
        </span>
      ))}
    </p>
  );
}
