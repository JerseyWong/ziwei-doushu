import { describe, expect, test } from 'vitest';
import {
  DATASET_MAX_YEAR,
  DATASET_MIN_YEAR,
  chartKey,
  decodeIds,
  encodeIds,
  joinParagraphs,
  splitParagraphs,
} from '@/lib/dataset/codec';

describe('datasetCodec', () => {
  test('范围常量', () => {
    expect(DATASET_MIN_YEAR).toBe(1950);
    expect(DATASET_MAX_YEAR).toBe(2050);
  });
  test('chartKey 边界', () => {
    expect(chartKey({ year: 1950, month: 1, day: 1, hour: 0, gender: 'male' })).toBe(0);
    expect(chartKey({ year: 1950, month: 1, day: 1, hour: 0, gender: 'female' })).toBe(1);
    expect(chartKey({ year: 1950, month: 1, day: 2, hour: 0, gender: 'male' })).toBe(24);
    expect(chartKey({ year: 2050, month: 12, day: 31, hour: 11, gender: 'female' })).toBe(885359);
    expect(chartKey({ year: 1949, month: 12, day: 31, hour: 11, gender: 'male' })).toBeNull();
    expect(chartKey({ year: 2051, month: 1, day: 1, hour: 0, gender: 'male' })).toBeNull();
    expect(chartKey({ year: 2023, month: 2, day: 29, hour: 0, gender: 'male' })).toBeNull();
  });
  test('LEB128 往返', () => {
    const ids = [0, 1, 127, 128, 16383, 16384, 946618];
    expect(decodeIds(encodeIds(ids))).toEqual(ids);
    expect(encodeIds([127]).length).toBe(1);
    expect(encodeIds([128]).length).toBe(2);
  });
  test('decodeIds 遇截断缓冲抛错', () => {
    expect(() => decodeIds(new Uint8Array([0x80]))).toThrow();
    expect(() => decodeIds(new Uint8Array([1, 0xff]))).toThrow();
  });
  test('roundtrip preserves odd whitespace', () => {
    for (const t of ['', 'a', 'a\n\nb', 'a\n\n\nb', '\n\na', 'a\n\n', ' a \n\n b ', '**【核心论断】**\n\n正文']) {
      expect(joinParagraphs(splitParagraphs(t))).toBe(t);
    }
  });
});
