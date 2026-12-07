// Repair only the known broken auth sections; refuse unrelated customer edits.
export function repairLuxmailAuthScreen(source: string): string {
  const replace = (before: string, after: string) => {
    if (!source.includes(before)) throw new Error('LuxMail auth source changed; reload before repairing.');
    source = source.replace(before, after);
  };
  replace("  const [isVerifying, setIsVerifying] = useState(false);", "  const [isVerifying, setIsVerifying] = useState(false);\n  const [resending, setResending] = useState(false);\n  const resendGuard = useRef(false);");
  replace("        const session = await supabase.auth.getSession();", "        const { data: { session } } = await supabase.auth.getSession();");
  replace("      const session = await supabase.auth.getSession();", "      const { data: { session } } = await supabase.auth.getSession();");
  replace(`        } else {
          setPendingEmail(email);
          setShowVerification(true);
          setError('Account created! Please check your email for the verification code.');
        }`, `        } else {
          onAuthSuccess();
        }`);
  replace(`                  onClick={() => {
                    setVerificationCode('');
                    setError('New code requested. Check your inbox.');
                    // In a real implementation this would trigger a resend
                  }}`, `                  disabled={resending || isVerifying}
                  onClick={async () => {
                    if (resendGuard.current || !pendingEmail) return;
                    resendGuard.current = true;
                    setResending(true);
                    setError('');
                    try {
                      await supabase.auth.resendCode(pendingEmail);
                      setVerificationCode('');
                      setError('New code sent. Check your inbox.');
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Could not send a new code.');
                    } finally {
                      resendGuard.current = false;
                      setResending(false);
                    }
                  }}`);
  return source;
}