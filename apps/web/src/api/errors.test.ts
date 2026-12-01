import { describe, expect, it } from 'vitest';
import { ApiError, FORM_MESSAGES, parseNestError } from './errors';

describe('parseNestError', () => {
  it('maps 400 messages onto fields and keeps the rest on the form', () => {
    const error = parseNestError(400, {
      statusCode: 400,
      message: [
        'email must be an email',
        'password must be longer than or equal to 8 characters',
        'property extra should not exist',
      ],
    });

    expect(error).toBeInstanceOf(ApiError);
    expect(error.fieldErrors.email).toBe('email must be an email');
    expect(error.fieldErrors.password).toBe(
      'password must be longer than or equal to 8 characters',
    );
    expect(error.formMessage).toBe('property extra should not exist');
  });

  it('maps guild name and description messages onto fields', () => {
    const error = parseNestError(400, {
      message: [
        'name must be longer than or equal to 1 characters',
        'description must be shorter than or equal to 500 characters',
      ],
    });

    expect(error.fieldErrors.name).toBe(
      'name must be longer than or equal to 1 characters',
    );
    expect(error.fieldErrors.description).toBe(
      'description must be shorter than or equal to 500 characters',
    );
  });

  it('maps channel emoji, type, and game tag messages onto fields', () => {
    const error = parseNestError(400, {
      message: [
        'emoji must be longer than or equal to 1 characters',
        'type must be one of the following values: text, voice',
        'gameTag must be a known game',
      ],
    });

    expect(error.fieldErrors.emoji).toBe(
      'emoji must be longer than or equal to 1 characters',
    );
    expect(error.fieldErrors.type).toBe(
      'type must be one of the following values: text, voice',
    );
    expect(error.fieldErrors.gameTag).toBe('gameTag must be a known game');
  });

  it('uses a form alert for 401, 409, and 429', () => {
    expect(
      parseNestError(401, { message: 'Invalid email or password' }),
    ).toMatchObject({
      fieldErrors: {},
      formMessage: FORM_MESSAGES.invalidLogin,
    });
    expect(
      parseNestError(409, {
        message: 'Email or username is already registered',
      }),
    ).toMatchObject({
      fieldErrors: {},
      formMessage: FORM_MESSAGES.conflict,
    });
    expect(parseNestError(429, { message: 'Too Many Requests' })).toMatchObject(
      {
        fieldErrors: {},
        formMessage: FORM_MESSAGES.throttled,
      },
    );
  });
});
