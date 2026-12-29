export class ParameterPropertyError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}
