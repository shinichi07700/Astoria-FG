export interface PasswordChangeInput {
  current: string;
  next: string;
  repeat: string;
  recovery?: boolean;
}

export function validatePasswordChange(input: PasswordChangeInput): string | null {
  if (!input.recovery && !input.current) return "Enter your current password";
  if (input.next.length < 8) return "New password must be at least 8 characters";
  if (input.next !== input.repeat) return "New passwords do not match";
  if (!input.recovery && input.next === input.current) return "New password must differ from the current one";
  return null;
}
