/**
 * 서버 전용: 허용 계정 목록(ALLOWED_EMAILS) 판정.
 * proxy(1차 관문)와 /api/preset(실제 사업체 이름을 돌려주는 곳)이 같은 규칙을 쓴다.
 * 목록이 비어 있으면 아무도 허용하지 않는다(fail-closed).
 */
export function allowedEmails(): string[] {
  return (process.env.ALLOWED_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowedEmail(email: string | null | undefined, list: string[] = allowedEmails()): boolean {
  if (!list.length || !email) return false;
  return list.includes(email.trim().toLowerCase());
}
