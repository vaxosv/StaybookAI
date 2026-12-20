import { BadGatewayException } from '@nestjs/common';
const errors: Record<number, string> = {
  401: 'The connection expired. Disconnect and reconnect your provider.',
  402: 'No credits remaining. Check your provider’s spending limit.',
  403: 'This account does not have permission to use the model.',
  429: 'Your provider’s usage limit was reached. Check your account before retrying.',
};

export function providerFailure(status?: number): never {
  const message = status && errors[status];
  throw new BadGatewayException(
    message || 'The provider did not return a valid complete response. No automatic retry was made.',
  );
}
