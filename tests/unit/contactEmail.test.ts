import { describe, expect, it } from 'vitest';
import { contactEmail } from '@/lib/server/contact';

describe('contactEmail', () => {
  it('取第一个邮箱并转小写、去空白', () => {
    expect(contactEmail(' Admin@Example.com , b@example.com')).toBe('admin@example.com');
  });
  it('未配置时返回空串', () => {
    expect(contactEmail(undefined)).toBe('');
    expect(contactEmail('')).toBe('');
  });
});
