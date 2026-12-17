"use client";

/**
 * Clerk still hydrates in RootClientShell. Do not replace server-rendered
 * children with a loading screen while `useAuth().isLoaded` is false.
 */
export function WorkspaceBootstrapGate({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
