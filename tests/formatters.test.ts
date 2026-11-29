import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  quoteIdent,
  quoteLiteral,
  parseNullPercentage,
  sanitizeTableName,
  serializeCsv,
  serializeJson,
} from '../src/lib/formatters.ts';

describe('SQL quoting helpers', () => {
  it('escapes double quotes inside identifiers', () => {
    assert.equal(quoteIdent('orders'), '"orders"');
    assert.equal(quoteIdent('user"orders'), '"user""orders"');
  });

  it('escapes single quotes inside string literals', () => {
    assert.equal(quoteLiteral('data.csv'), "'data.csv'");
    assert.equal(quoteLiteral("o'reilly.csv"), "'o''reilly.csv'");
  });

  it('sanitizes uploaded filenames to valid table names', () => {
    assert.equal(sanitizeTableName('My Sales-2026.csv'), 'my_sales_2026');
    assert.equal(sanitizeTableName('...csv'), 'uploaded_table');
  });
});

describe('parseNullPercentage', () => {
  it('parses numbers and percentage strings safely', () => {
    assert.equal(parseNullPercentage(12.5), 12.5);
    assert.equal(parseNullPercentage('4.25%'), 4.25);
    assert.equal(parseNullPercentage('  0.00 % '), 0);
    assert.equal(parseNullPercentage(null), 0);
    assert.equal(parseNullPercentage('invalid'), 0);
  });
});

describe('CSV and JSON serialization', () => {
  it('serializes CSV with UTF-8 BOM and proper RFC-4180 escaping', () => {
    const csv = serializeCsv(
      ['id', 'name', 'notes'],
      [
        { id: 1, name: 'Электроника', notes: 'Обычный, заказ' },
        { id: 2, name: 'Мебель "Люкс"', notes: null },
      ]
    );

    assert.ok(csv.startsWith('\uFEFF'));
    const lines = csv.slice(1).split('\n');
    assert.equal(lines[0], 'id,name,notes');
    assert.equal(lines[1], '1,Электроника,"Обычный, заказ"');
    assert.equal(lines[2], '2,"Мебель ""Люкс""",');
  });

  it('returns empty string for CSV without columns', () => {
    assert.equal(serializeCsv([], [{ a: 1 }]), '');
  });

  it('serializes rows to formatted JSON', () => {
    const json = serializeJson([{ order_id: 1001, category: 'Электроника' }]);
    assert.deepEqual(JSON.parse(json), [{ order_id: 1001, category: 'Электроника' }]);
  });
});
