/** 对外联系邮箱：取 ADMIN_EMAILS（逗号分隔）的第一个，请求时读取，不写进代码。 */
export function contactEmail(adminEmails: string | undefined = process.env.ADMIN_EMAILS): string {
  return (adminEmails ?? '').split(',')[0]?.trim().toLowerCase() ?? '';
}
