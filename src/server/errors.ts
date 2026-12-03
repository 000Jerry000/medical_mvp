/** サービス層の業務エラー。画面ではメッセージを表示し、API では status / code を返す。 */
export class ServiceError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
