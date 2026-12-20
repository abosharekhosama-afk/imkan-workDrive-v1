import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getSheetFunction, searchSheetFunctions, isSupportedFunctionName, SHEET_FUNCTION_REGISTRY } from './function-registry.ts';
import { SHEET_FUNCTION_CATALOG, searchSheetFunctionCatalog, sheetFunctionsMissingArabic } from './function-catalog.ts';
import { evalFormula } from './model.ts';

describe('function-registry', () => {
  it('finds supported SUM function', () => {
    assert.equal(getSheetFunction('sum')?.name, 'SUM');
    assert.equal(isSupportedFunctionName('IF'), true);
    assert.equal(isSupportedFunctionName('ACOS'), true);
    assert.equal(isSupportedFunctionName('BESSELJ'), false);
  });
  it('filters by query and category', () => {
    const hits = searchSheetFunctions('sum', 'Statistical');
    assert.ok(hits.some((f) => f.name === 'SUM'));
  });
});

describe('function evaluation', () => {
  it('evaluates SUM through existing engine', () => {
    const sheet = { id: 's', name: 'S', cells: { A1: { value: 10 }, A2: { value: 20 } } };
    const result = evalFormula('=SUM(A1:A2)', sheet as any);
    assert.equal(result, 30);
  });
  it('returns NAME error for unknown function', () => {
    const sheet = { id: 's', name: 'S', cells: {} };
    assert.throws(() => evalFormula('=BESSELJ(1,1)', sheet as any), /function/);
  });
});

describe('expanded function registry', () => {
  const sheet = {
    id: 's',
    name: 'S',
    cells: {
      A1: { value: 10 }, A2: { value: 20 }, A3: { value: 20 }, A4: { value: 40 },
      B1: { value: 'hello world' }, B2: { value: '2026-01-15' },
    },
  } as any;
  const ev = (f: string) => evalFormula(f, sheet);

  it('registry and catalog stay in sync with Arabic descriptions', () => {
    assert.equal(SHEET_FUNCTION_CATALOG.length, SHEET_FUNCTION_REGISTRY.length);
    assert.deepEqual(sheetFunctionsMissingArabic(), []);
    assert.ok(SHEET_FUNCTION_REGISTRY.length >= 150);
    assert.ok(searchSheetFunctionCatalog('وسيط').some((f) => f.name === 'MEDIAN'));
    assert.ok(searchSheetFunctionCatalog('median').some((f) => f.name === 'MEDIAN'));
  });
  it('evaluates statistical additions', () => {
    assert.equal(ev('=MEDIAN(A1:A4)'), 20);
    assert.equal(ev('=MODE(A1:A4)'), 20);
    assert.equal(ev('=COUNTBLANK(A1:A5)'), 1);
    assert.equal(ev('=PERCENTILE(A1:A4,0.5)'), 20);
    assert.equal(ev('=QUARTILE(A1:A4,2)'), 20);
    assert.ok(Math.abs(ev('=STDEVP(A1:A4)') - Math.sqrt(118.75)) < 1e-9);
    assert.equal(ev('=VARP(A1:A4)'), 118.75);
  });
  it('evaluates text additions', () => {
    assert.equal(ev('=PROPER(B1)'), 'Hello World');
    assert.equal(ev('=TEXTJOIN("-",TRUE,"a","","b")'), 'a-b');
    assert.equal(ev('=SUBSTITUTE(B1,"world","sheet")'), 'hello sheet');
    assert.equal(ev('=FIND("world",B1)'), 7);
    assert.equal(ev('=SEARCH("WORLD",B1)'), 7);
    assert.equal(ev('=EXACT("a","A")'), false);
    assert.equal(ev('=REPT("ab",3)'), 'ababab');
    assert.equal(ev('=CHAR(65)'), 'A');
    assert.equal(ev('=CODE("A")'), 65);
  });
  it('evaluates logical and lookup additions', () => {
    assert.equal(ev('=XOR(TRUE,FALSE)'), true);
    assert.equal(ev('=IFS(A1>100,"big",A1>5,"mid",TRUE,"small")'), 'mid');
    assert.equal(ev('=SWITCH(2,1,"one",2,"two","other")'), 'two');
    assert.equal(ev('=CHOOSE(2,"a","b","c")'), 'b');
    assert.equal(ev('=ROW(B2)'), 2);
    assert.equal(ev('=COLUMN(B2)'), 2);
    assert.equal(ev('=ROWS(A1:B4)'), 4);
    assert.equal(ev('=COLUMNS(A1:B4)'), 2);
  });
  it('evaluates math additions', () => {
    assert.equal(ev('=PRODUCT(A1:A2)'), 200);
    assert.equal(ev('=SQRT(81)'), 9);
    assert.equal(ev('=INT(-1.5)'), -2);
    assert.equal(ev('=CEILING(4.1,2)'), 6);
    assert.equal(ev('=FLOOR(4.9,2)'), 4);
    assert.equal(ev('=GCD(12,18)'), 6);
    assert.equal(ev('=LCM(4,6)'), 12);
    assert.equal(ev('=FACT(5)'), 120);
    assert.equal(ev('=COMBIN(5,2)'), 10);
    assert.ok(Math.abs(ev('=LOG(1000)') - 3) < 1e-9);
    assert.equal(ev('=SIGN(-3)'), -1);
  });
  it('evaluates date additions', () => {
    assert.equal(ev('=TIME(9,30,0)'), '09:30:00');
    assert.equal(ev('=HOUR("09:30:00")'), 9);
    assert.equal(ev('=EDATE(B2,1)'), '2026-02-15');
    assert.equal(ev('=EOMONTH(B2,0)'), '2026-01-31');
    assert.equal(ev('=DAYS("2026-01-20",B2)'), 5);
    assert.equal(ev('=DATEDIF(B2,"2026-03-15","M")'), 2);
    assert.equal(ev('=WEEKDAY("2026-01-18")'), 1); // Sunday
    assert.equal(ev('=NETWORKDAYS("2026-01-19","2026-01-23")'), 5); // Mon..Fri
  });
  it('evaluates information additions', () => {
    assert.equal(ev('=ISBLANK(C1)'), true);
    assert.equal(ev('=ISNUMBER(A1)'), true);
    assert.equal(ev('=ISTEXT(B1)'), true);
    assert.equal(ev('=ISERROR(NA())'), true);
    assert.equal(ev('=ISNA(NA())'), true);
    assert.equal(ev('=N(TRUE)'), 1);
  });
});

describe('function breadth batch 2', () => {
  const sheet = { id: 's', name: 'S', cells: {
    A1: { value: -1000 }, A2: { value: 300 }, A3: { value: 400 }, A4: { value: 500 },
    B1: { formula: '=SUM(A2:A4)', value: null },
  } } as any;
  const ev = (f: string) => evalFormula(f, sheet);
  it('financial functions', () => {
    assert.ok(Math.abs(ev('=PMT(0.05/12,60,10000)') + 188.71) < 0.05);
    assert.ok(Math.abs(ev('=FV(0.05,10,-100)') - 1257.79) < 0.05);
    assert.ok(Math.abs(ev('=NPV(0.1,300,400,500)') - 979.0) < 0.5);
    assert.ok(Math.abs(ev('=IRR(A1:A4)') - 0.088) < 0.01);
  });
  it('statistical, date, lookup and text additions', () => {
    assert.equal(ev('=COUNTUNIQUE(A2:A4,300)'), 3);
    assert.ok(Math.abs(ev('=GEOMEAN(2,8)') - 4) < 1e-9);
    assert.ok(Math.abs(ev('=HARMEAN(2,2)') - 2) < 1e-9);
    assert.equal(ev('=WORKDAY("2026-01-16",1)'), '2026-01-19'); // Fri -> Mon
    assert.equal(ev('=ISOWEEKNUM("2026-01-01")'), 1);
    assert.equal(ev('=ADDRESS(2,3)'), '$C$2');
    assert.equal(ev('=INDIRECT("A2")'), 300);
    assert.equal(ev('=FORMULATEXT(B1)'), '=SUM(A2:A4)');
    assert.equal(ev('=TEXTBEFORE("a-b","-")'), 'a');
    assert.equal(ev('=TEXTAFTER("a-b","-")'), 'b');
    assert.equal(ev('=MROUND(10,3)'), 9);
    assert.equal(ev('=QUOTIENT(10,3)'), 3);
    assert.ok(Math.abs(ev('=DEGREES(PI())') - 180) < 1e-9);
    assert.equal(ev('=TYPE("x")'), 2);
  });
});
