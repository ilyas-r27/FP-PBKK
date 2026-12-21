import {
  ClassConstructor,
  plainToInstance,
  Transform,
} from 'class-transformer';

/** Trim strings so "  " counts as empty for @IsNotEmpty. */
export const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/**
 * Multipart forms send every field as a string. This turns
 * "true"/"false" into booleans and leaves other values alone.
 */
export const ToBoolean = () =>
  Transform(({ value }: { value: unknown }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  });

/**
 * Accepts an array, a JSON array string (multipart) or "a,b,c" (query
 * string) and returns an array of trimmed, non-empty strings.
 */
export const ToStringArray = () =>
  Transform(({ value }: { value: unknown }) => {
    if (Array.isArray(value))
      return value.map((v) => String(v).trim()).filter(Boolean);
    if (typeof value !== 'string') return value;
    const text = value.trim();
    if (text.startsWith('[')) {
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return value; // left as a string: the validator reports it
      }
    }
    return text
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  });

/**
 * Multipart sends nested data as a JSON string. This parses it and, with
 * `cls`, turns the items into class instances so @ValidateNested checks them.
 */
export const ParseJson = <T>(cls?: ClassConstructor<T>) =>
  // obj[key] is the raw input: @Type() would already have mangled `value`.
  Transform(
    ({ obj, key, value }: { obj: object; key: string; value: unknown }) => {
      const raw = (obj as Record<string, unknown>)[key];
      if (typeof raw !== 'string') return value;
      try {
        const parsed: unknown = JSON.parse(raw);
        return cls && typeof parsed === 'object' && parsed !== null
          ? plainToInstance(cls, parsed)
          : parsed;
      } catch {
        return raw; // left as a string: the validator reports it
      }
    },
  );
