export class ApplicationError extends Error {
  readonly statusCode: number;
  readonly isPublic: boolean;

  constructor(message: string, statusCode: number, isPublic: boolean) {
    super(message);
    this.name = "ApplicationError";
    this.statusCode = statusCode;
    this.isPublic = isPublic;
  }
}
