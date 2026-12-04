export class CoolwearError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'CoolwearError'
    this.code = code
  }
}
