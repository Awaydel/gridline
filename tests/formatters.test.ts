import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  quoteIdent,
  quoteLiteral,
  parseNullPercentage,
  sanitizeTableName,
  serializeCsv,
  serializeJson,
  hasOuterWhitespace,
  formatCompactNumber,
  buildExplainSql,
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

describe('UI formatting helpers', () => {
  it('detects outer whitespace in string cells', () => {
    assert.equal(hasOuterWhitespace('  Комплектующие '), true);
    assert.equal(hasOuterWhitespace('Электроника'), false);
    assert.equal(hasOuterWhitespace(''), false);
    assert.equal(hasOuterWhitespace(123), false);
    assert.equal(hasOuterWhitespace(null), false);
  });

  it('formats large numbers compactly for chart axes', () => {
    assert.equal(formatCompactNumber(1_200_000), '1.2 млн');
    assert.equal(formatCompactNumber(580_000), '580 тыс.');
    assert.equal(formatCompactNumber(2500), '2\u00a0500');
  });

  it('builds EXPLAIN SQL without double prefix or trailing semicolons', () => {
    assert.equal(buildExplainSql('SELECT * FROM orders;'), 'EXPLAIN SELECT * FROM orders');
    assert.equal(buildExplainSql('EXPLAIN SELECT 1; '), 'EXPLAIN SELECT 1');
    assert.equal(buildExplainSql('   '), '');
  });
});
