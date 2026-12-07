export interface ProjectUser {
  id: string;
  email?: string | null;
  displayName?: string | null;
}
export interface ProjectAuth {
  getUser(): Promise<ProjectUser | null>;
  signIn(email: string, password: string): Promise<ProjectUser | { verificationRequired: true }>;
  signUp(email: string, password: string, name?: string): Promise<ProjectUser | { verificationRequired: true }>;
  verifyEmail(email: string, code: string): Promise<ProjectUser>;
  resendCode(email: string): Promise<unknown>;
  signInWithGoogle(): Promise<ProjectUser>;
  signOut(): Promise<unknown>;
  onChange(callback: (user: ProjectUser | null) => void): () => void;
  invoke(name: string, body: Record<string, unknown>): Promise<{ isAdmin?: boolean }>;
}
export function createProjectAuthAdapter(load: () => Promise<ProjectAuth>) {
  const shape = (user: ProjectUser | null) => user?.id ? {
    user: { id: user.id, email: user.email ?? '', user_metadata: { name: user.displayName ?? '' } },
  } : null;
  type Session = ReturnType<typeof shape>;
  const authenticate = async (operation: (sdk: ProjectAuth) => Promise<ProjectUser | { verificationRequired: true }>) => {
    try {
      const result = await operation(await load());
      if ('verificationRequired' in result) return { data: { user: null }, error: { message: 'Verification required. Enter the code sent to your email.' } };
      return { data: { user: shape(result)?.user ?? null }, error: null };
    } catch (error) {
      return { data: { user: null }, error: { message: error instanceof Error ? error.message : 'Sign in failed.' } };
    }
  };
  return {
    getSession: async () => ({ data: { session: shape(await (await load()).getUser()) } }),
    getUser: async () => ({ data: { user: shape(await (await load()).getUser())?.user ?? null } }),
    signInWithPassword: ({ email, password }: { email: string; password: string }) => authenticate(sdk => sdk.signIn(email, password)),
    signUp: ({ email, password, options }: { email: string; password: string; options?: { data?: { name?: string } } }) => authenticate(sdk => sdk.signUp(email, password, options?.data?.name)),
    signInWithOAuth: (_options: unknown) => authenticate(sdk => sdk.signInWithGoogle()),
    verifyEmail: (email: string, code: string) => authenticate(sdk => sdk.verifyEmail(email, code)),
    resendCode: async (email: string) => { await (await load()).resendCode(email); },
    signOut: async () => { await (await load()).signOut(); return { error: null }; },
    onAuthStateChange: (callback: (event: string, session: Session) => void) => {
      let cancelled = false;
      let unsubscribe: (() => void) | undefined;
      void load().then(sdk => {
        if (cancelled) return;
        unsubscribe = sdk.onChange(user => { if (!cancelled) callback(user ? 'SIGNED_IN' : 'SIGNED_OUT', shape(user)); });
      }).catch(() => {});
      return { data: { subscription: { unsubscribe: () => { cancelled = true; unsubscribe?.(); } } } };
    },
  };
}