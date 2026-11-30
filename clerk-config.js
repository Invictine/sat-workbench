export function clerkIssuer(publishableKey) {
  const match = /^pk_(?:test|live)_([A-Za-z0-9_-]+={0,2})$/.exec(publishableKey ?? '');
  if (!match) return null;
  try {
    const domain = atob(match[1].replace(/-/g, '+').replace(/_/g, '/'));
    if (!/^(?:[a-z0-9-]+\.)+[a-z0-9-]+\$$/i.test(domain)) return null;
    return new URL(`https://${domain.slice(0, -1)}`).origin;
  } catch {
    return null;
  }
}
