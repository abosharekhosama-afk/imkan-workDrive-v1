import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeSpillState, evalFormula, evalFormulaArray, formulaDisplay } from './model.ts';
import { SHEET_FUNCTION_REGISTRY } from './function-registry.ts';
import { SHEET_FUNCTION_CATALOG, sheetFunctionsMissingArabic } from './function-catalog.ts';

const sheet = {
  id: 's', name: 'Data',
  cells: {
    A1: { value: 10 }, A2: { value: 20 }, A3: { value: 20 }, A4: { value: 40 },
    B1: { value: 'hello world' }, B2: { value: '2026-01-15' },
    C1: { formula: '=SUM(A1:A4)', value: null },
    D1: { value: 'Fruit' }, E1: { value: 'Qty' },
    D2: { value: 'Apple' }, E2: { value: 10 },
    D3: { value: 'Pear' }, E3: { value: 20 },
    D4: { value: 'Apple' }, E4: { value: 30 },
    G1: { value: 'Fruit' }, H1: { value: 'Qty' },
    G2: { value: 'Apple' }, H2: { value: '>15' },
  },
  hiddenRows: [1],
} as any;
const wb = { schema: 7, type: 'SHEET', title: 'Book', activeSheet: 's', sheets: [sheet, { id: 's2', name: 'Second', cells: {} }] } as any;
const ev = (f: string) => evalFormula(f, sheet, new Set(), wb);
const arr = (f: string) => evalFormulaArray(f, sheet, new Set(), wb);
const approx = (actual: any, expected: number, tol = 1e-6) =>
  assert.ok(Math.abs(Number(actual) - expected) < tol, `${actual} !~= ${expected}`);

describe('registry breadth', () => {
  it('has 300+ functions, all with Arabic picker entries', () => {
    assert.ok(SHEET_FUNCTION_REGISTRY.length >= 300, `only ${SHEET_FUNCTION_REGISTRY.length}`);
    assert.equal(SHEET_FUNCTION_CATALOG.length, SHEET_FUNCTION_REGISTRY.length);
    assert.deepEqual(sheetFunctionsMissingArabic(), []);
    const names = SHEET_FUNCTION_REGISTRY.map((f) => f.name);
    assert.equal(new Set(names).size, names.length, 'duplicate function names');
  });
});

describe('text functions', () => {
  it('evaluates new text functions exactly', () => {
    assert.equal(ev('=REPLACE(B1,7,5,"sheet")'), 'hello sheet');
    assert.equal(ev('=UNICHAR(9731)'), '☃');
    assert.equal(ev('=UNICODE("A")'), 65);
    assert.equal(ev('=FIXED(1234.567,2)'), '1,234.57');
    assert.equal(ev('=FIXED(1234.567,1,TRUE)'), '1234.6');
    assert.equal(ev('=DOLLAR(-1234.5)'), '($1,234.50)');
    assert.equal(ev('=NUMBERVALUE("1.234,56",",",".")'), 1234.56);
    assert.equal(ev('=NUMBERVALUE("50%")'), 0.5);
    assert.equal(ev('=VALUETOTEXT(42)'), '42');
    assert.equal(ev('=REGEXTEST("abc123","[0-9]+")'), true);
    assert.equal(ev('=REGEXEXTRACT("abc123","[0-9]+")'), '123');
    assert.equal(ev('=REGEXREPLACE("a1b2","[0-9]","#")'), 'a#b#');
    assert.equal(ev('=REGEXREPLACE("a1b2","[0-9]","#",2)'), 'a1b#');
    assert.equal(ev('=LENB("aب")'), 3);
    assert.equal(ev('=LEFTB("hello",3)'), 'hel');
    assert.equal(ev('=RIGHTB("hello",2)'), 'lo');
    assert.equal(ev('=MIDB("hello",2,3)'), 'ell');
    assert.equal(ev('=FINDB("world",B1)'), 7);
    assert.equal(ev('=SEARCHB("WORLD",B1)'), 7);
    assert.equal(ev('=ENCODEURL("a b&c")'), 'a%20b%26c');
    assert.equal(ev('=HYPERLINK("https://example.com","Example")'), 'Example');
    assert.deepEqual(arr('=TEXTSPLIT("a,b;c,d",",",";")'), [['a', 'b'], ['c', 'd']]);
  });
});

describe('date functions', () => {
  it('evaluates new date functions exactly', () => {
    assert.equal(ev('=TIMEVALUE("12:00:00")'), 0.5);
    assert.equal(ev('=HOUR(TIMEVALUE("09:30:00"))'), 9);
    approx(ev('=YEARFRAC("2026-01-01","2027-01-01",3)'), 1);
    assert.equal(ev('=DAYS360("2026-01-01","2026-02-01")'), 30);
    assert.equal(ev('=NETWORKDAYS.INTL("2026-01-19","2026-01-24",11)'), 6); // Mon..Sat, Sunday-only weekend
    assert.equal(ev('=NETWORKDAYS.INTL("2026-01-19","2026-01-25","0000011")'), 5);
    assert.equal(ev('=WORKDAY.INTL("2026-01-16",1,1)'), '2026-01-19'); // Fri -> Mon
    assert.equal(ev('=WORKDAY.INTL("2026-01-16",1,11)'), '2026-01-17'); // Sunday-only weekend
  });
});

describe('lookup and dynamic arrays', () => {
  it('evaluates lookup additions', () => {
    assert.equal(ev('=LOOKUP(25,A1:A4)'), 20);
    assert.equal(ev('=LOOKUP(2,{1,2,3},{"a","b","c"})'), 'b');
    assert.equal(ev('=XMATCH(40,A1:A4)'), 4);
    assert.equal(ev('=XMATCH(99,A1:A4,"missing")'), 'missing');
    assert.equal(ev('=XMATCH(25,A1:A4,,-1)'), 2);
    assert.equal(ev('=OFFSET(A1,1,0)'), 20);
    assert.equal(ev('=SUM(OFFSET(A1,0,0,2,1))'), 30);
  });
  it('spills dynamic array functions', () => {
    assert.deepEqual(arr('=FILTER(A1:A4,A1:A4>15)'), [[20], [20], [40]]);
    assert.deepEqual(arr('=SORT(A1:A4,1,-1)'), [[40], [20], [20], [10]]);
    assert.deepEqual(arr('=SORTBY(D2:D4,E2:E4,-1)'), [['Apple'], ['Pear'], ['Apple']]);
    assert.deepEqual(arr('=UNIQUE(A1:A4)'), [[10], [20], [40]]);
    assert.deepEqual(arr('=UNIQUE(A1:A4,,TRUE)'), [[10], [40]]);
    assert.deepEqual(arr('=SEQUENCE(2,3,10,5)'), [[10, 15, 20], [25, 30, 35]]);
    assert.deepEqual(arr('=TAKE(A1:A4,2)'), [[10], [20]]);
    assert.deepEqual(arr('=TAKE(A1:A4,-1)'), [[40]]);
    assert.deepEqual(arr('=DROP(A1:A4,3)'), [[40]]);
    assert.deepEqual(arr('=HSTACK(A1:A2,E2:E3)'), [[10, 10], [20, 20]]);
    assert.deepEqual(arr('=VSTACK(A1:A2,A4)'), [[10], [20], [40]]);
    assert.deepEqual(arr('=TOROW(A1:A3)'), [[10, 20, 20]]);
    assert.deepEqual(arr('=TOCOL(D2:E3)'), [['Apple'], [10], ['Pear'], [20]]);
    assert.deepEqual(arr('=WRAPROWS(SEQUENCE(1,5),2)'), [[1, 2], [3, 4], [5, '#N/A']]);
    assert.deepEqual(arr('=WRAPCOLS(SEQUENCE(5),2)'), [[1, 4], [2, 5], [3, '#N/A']]);
    assert.deepEqual(arr('=CHOOSECOLS(D2:E3,2)'), [[10], [20]]);
    assert.deepEqual(arr('=CHOOSEROWS(A1:A4,4,1)'), [[40], [10]]);
    assert.deepEqual(arr('=TRANSPOSE(A1:A3)'), [[10, 20, 20]]);
    const rand = arr('=RANDARRAY(2,2,1,6,TRUE)');
    assert.equal(rand.length, 2);
    assert.ok(rand.flat().every((v) => Number.isInteger(v) && v >= 1 && v <= 6));
  });
  it('evaluates matrix functions', () => {
    assert.deepEqual(arr('=MMULT({1,2;3,4},{5,6;7,8})'), [[19, 22], [43, 50]]);
    const inv = arr('=MINVERSE({4,7;2,6})');
    approx(inv[0][0], 0.6, 1e-12); approx(inv[0][1], -0.7, 1e-12);
    approx(inv[1][0], -0.2, 1e-12); approx(inv[1][1], 0.4, 1e-12);
    assert.equal(ev('=MDETERM({4,7;2,6})'), 10);
    assert.deepEqual(arr('=MUNIT(2)'), [[1, 0], [0, 1]]);
  });
  it('array constants, broadcasting, LET and operators', () => {
    assert.equal(ev('=SUM({1,2,3,4})'), 10);
    assert.deepEqual(arr('=A1:A3*2'), [[20], [40], [40]]);
    assert.deepEqual(arr('=A1:A3+A1:A3'), [[20], [40], [40]]);
    assert.deepEqual(arr('=IF(A1:A3>15,"big","small")'), [['small'], ['big'], ['big']]);
    assert.equal(ev('=LET(x,5,y,3,x*y+1)'), 16);
    assert.equal(ev('=2^3^2'), 64);
    assert.equal(ev('=50%+1'), 1.5);
    assert.equal(ev('="a"&1&"b"'), 'a1b');
    assert.equal(ev('=SUM(A1:A4)+MAX(A1:A4)'), 130);
    assert.equal(ev('=ABS(A1:A2)'), 10); // origin value
    assert.deepEqual(arr('=ABS({-1,2;-3,4})'), [[1, 2], [3, 4]]);
  });
  it('spill state, blocked spill, spill reference and CSE display', () => {
    const s2 = { id: 'x', name: 'X', cells: {
      A1: { value: 1 }, A2: { value: 2 }, A3: { value: 2 },
      C1: { formula: '=UNIQUE(A1:A3)', value: null },
      E1: { formula: '=SUM(C1#)', value: null },
    } } as any;
    const state = computeSpillState(s2);
    assert.equal(state.values.get('C2')?.value, 2);
    assert.equal(evalFormula('=SUM(C1#)', s2), 3);
    const blocked = { id: 'x', name: 'X', cells: {
      A1: { value: 1 }, A2: { value: 2 },
      C1: { formula: '=UNIQUE(A1:A2)', value: null }, C2: { value: 'occupied' },
    } } as any;
    assert.ok(computeSpillState(blocked).blockedOrigins.has('C1'));
    assert.equal(formulaDisplay(blocked.cells.C1, blocked, undefined, 'C1'), '#SPILL!');
    const cse = { id: 'x', name: 'X', cells: {
      A1: { value: 3 }, A2: { value: 4 },
      C1: { formula: '=A1:A2*10', value: null, arrayFormula: true, arrayRange: 'C1:C2' },
      C2: { formula: '=A1:A2*10', value: null, arrayFormula: true, arrayRange: 'C1:C2' },
    } } as any;
    assert.equal(formulaDisplay(cse.cells.C1, cse, undefined, 'C1'), '30');
    assert.equal(formulaDisplay(cse.cells.C2, cse, undefined, 'C2'), '40');
  });
});

describe('statistical functions', () => {
  it('evaluates descriptive statistics', () => {
    assert.equal(ev('=AVERAGEIFS(E2:E4,D2:D4,"Apple")'), 20);
    approx(ev('=STDEV.S(A1:A4)'), Math.sqrt(158.33333333333334));
    approx(ev('=STDEV.P(A1:A4)'), Math.sqrt(118.75));
    approx(ev('=VAR.S(A1:A4)'), 158.33333333333334);
    assert.equal(ev('=VAR.P(A1:A4)'), 118.75);
    assert.equal(ev('=MODE.SNGL(A1:A4)'), 20);
    assert.deepEqual(arr('=MODE.MULT(1,2,2,3,3)'), [[2], [3]]);
    assert.equal(ev('=PERCENTILE.INC(A1:A4,0.5)'), 20);
    assert.equal(ev('=PERCENTILE.EXC(A1:A4,0.5)'), 20);
    assert.equal(ev('=QUARTILE.EXC(A1:A4,2)'), 20);
    approx(ev('=PERCENTRANK.INC(A1:A4,20)'), 0.333);
    assert.equal(ev('=RANK.AVG(20,A1:A4)'), 2.5);
    approx(ev('=SKEW(1,2,3,4,5)'), 0, 1e-12);
    assert.equal(ev('=DEVSQ(A1:A4)'), 475);
    assert.equal(ev('=AVEDEV(A1:A4)'), 8.75);
    assert.equal(ev('=TRIMMEAN({1,2,3,4,5,6,7,8,9,100},0.2)'), 5.5);
  });
  it('evaluates regression statistics', () => {
    assert.equal(ev('=CORREL({1,2,3},{2,4,6})'), 1);
    approx(ev('=COVARIANCE.P({1,2,3},{2,4,6})'), 4 / 3);
    assert.equal(ev('=COVARIANCE.S({1,2,3},{2,4,6})'), 2);
    assert.equal(ev('=RSQ({2,4,6},{1,2,3})'), 1);
    assert.equal(ev('=SLOPE({2,4,6},{1,2,3})'), 2);
    assert.equal(ev('=INTERCEPT({3,5,7},{1,2,3})'), 1);
    assert.equal(ev('=STEYX({2,4,6},{1,2,3})'), 0);
    assert.equal(ev('=FORECAST(4,{2,4,6},{1,2,3})'), 8);
    assert.equal(ev('=FORECAST.LINEAR(4,{2,4,6},{1,2,3})'), 8);
    assert.deepEqual(arr('=TREND({2,4,6},{1,2,3},{4;5})'), [[8], [10]]);
    assert.deepEqual(arr('=FREQUENCY({1,2,3,4},{2,3})'), [[2], [1], [1]]);
    assert.equal(ev('=PROB({1,2,3},{0.2,0.3,0.5},2,3)'), 0.8);
    assert.equal(ev('=STANDARDIZE(15,10,5)'), 1);
  });
  it('evaluates distributions', () => {
    assert.equal(ev('=NORM.S.DIST(0,TRUE)'), 0.5);
    approx(ev('=NORM.S.INV(0.975)'), 1.959963984540054, 1e-6);
    assert.equal(ev('=NORM.DIST(10,10,5,TRUE)'), 0.5);
    approx(ev('=NORM.INV(0.975,10,5)'), 19.79981992270027, 1e-5);
    approx(ev('=LOGNORM.DIST(1,0,1,TRUE)'), 0.5);
    approx(ev('=LOGNORM.INV(0.5,0,1)'), 1);
    assert.equal(ev('=T.DIST.2T(0,10)'), 1);
    approx(ev('=T.INV.2T(0.05,10)'), 2.2281388519649385, 1e-6);
    approx(ev('=T.DIST(0,10,TRUE)'), 0.5);
    approx(ev('=CHISQ.DIST.RT(3.841458820694124,1)'), 0.05, 1e-6);
    approx(ev('=CHISQ.INV.RT(0.05,1)'), 3.841458820694124, 1e-5);
    approx(ev('=CHISQ.DIST(3.841458820694124,1,TRUE)'), 0.95, 1e-6);
    approx(ev('=BINOM.DIST(6,10,0.5,FALSE)'), 0.205078125, 1e-12);
    approx(ev('=BINOM.DIST(6,10,0.5,TRUE)'), 0.828125, 1e-9);
    approx(ev('=POISSON.DIST(2,5,FALSE)'), Math.exp(-5) * 25 / 2, 1e-9);
    approx(ev('=EXPON.DIST(1,1,TRUE)'), 1 - Math.exp(-1), 1e-9);
    approx(ev('=WEIBULL.DIST(2,1.5,2,TRUE)'), 1 - Math.exp(-1), 1e-9);
    assert.equal(ev('=GAMMA(5)'), 24);
    approx(ev('=GAMMALN(5)'), Math.log(24), 1e-9);
    approx(ev('=GAMMA.DIST(2,2,1,TRUE)'), 1 - 3 * Math.exp(-2), 1e-9);
    approx(ev('=BETA.DIST(0.5,2,2,TRUE)'), 0.5, 1e-9);
    approx(ev('=CONFIDENCE.NORM(0.05,10,100)'), 1.959963984540054, 1e-6);
    approx(ev('=CONFIDENCE.T(0.05,10,11)'), 2.2281388519649385 * 10 / Math.sqrt(11), 1e-5);
    approx(ev('=F.DIST.RT(1,10,10)'), 0.5, 1e-9);
    approx(ev('=F.INV.RT(0.5,10,10)'), 1, 1e-6);
    approx(ev('=HYPGEOM.DIST(1,2,3,10,FALSE)'), 42 / 90, 1e-9);
    approx(ev('=NEGBINOM.DIST(2,3,0.5,FALSE)'), 6 * 0.5 ** 5, 1e-9);
    approx(ev('=Z.TEST({1,2,3,4,5},3,2)'), 0.5, 1e-9);
  });
});

describe('financial functions', () => {
  it('evaluates annuity and depreciation functions', () => {
    approx(ev('=RATE(60,-188.7123364,10000)'), 0.05 / 12, 1e-6);
    approx(ev('=NPER(0.1,-402.1148036,1000)'), 3, 1e-6);
    assert.equal(ev('=IPMT(0.1,1,3,1000)'), -100);
    approx(ev('=PPMT(0.1,1,3,1000)'), -302.1148036253775, 1e-6);
    approx(ev('=CUMIPMT(0.1,3,1000,1,2,0)'), -169.7885195746225, 1e-6);
    approx(ev('=CUMPRINC(0.1,3,1000,1,1,0)'), -302.1148036253775, 1e-6);
    assert.equal(ev('=SLN(10000,1000,10)'), 900);
    approx(ev('=SYD(10000,1000,10,1)'), 18000 / 11, 1e-9);
    assert.equal(ev('=DDB(10000,1000,10,1)'), 2000);
    approx(ev('=DB(10000,1000,10,1)'), 10000 * (1 - 0.1 ** 0.1), 1e-6);
    approx(ev('=VDB(10000,1000,10,0,1)'), 2000, 1e-9);
    approx(ev('=EFFECT(0.05,12)'), (1 + 0.05 / 12) ** 12 - 1, 1e-12);
    approx(ev('=NOMINAL(EFFECT(0.05,12),12)'), 0.05, 1e-12);
  });
  it('evaluates cash-flow and security functions', () => {
    assert.equal(ev('=XNPV(0,{-1000,1100},{"2026-01-01","2027-01-01"})'), 100);
    approx(ev('=XIRR({-1000,1100},{"2026-01-01","2027-01-01"})'), 0.1, 1e-9);
    approx(ev('=MIRR({-1000,500,600},0.1,0.1)'), Math.sqrt(1.15) - 1, 1e-9);
    approx(ev('=FVSCHEDULE(1000,{0.05,0.06})'), 1113, 1e-9);
    assert.equal(ev('=DOLLARDE(1.02,16)'), 1.125);
    approx(ev('=DOLLARFR(1.125,16)'), 1.02, 1e-12);
    approx(ev('=DISC("2026-01-01","2027-01-01",95,100,3)'), 0.05, 1e-9);
    approx(ev('=INTRATE("2026-01-01","2027-01-01",95,100,3)'), 5 / 95, 1e-9);
    approx(ev('=RECEIVED("2026-01-01","2027-01-01",95,0.05,3)'), 100, 1e-9);
    approx(ev('=PRICEDISC("2026-01-01","2027-01-01",0.05,100,3)'), 95, 1e-9);
    approx(ev('=YIELDDISC("2026-01-01","2027-01-01",95,100,3)'), 5 / 95, 1e-9);
    approx(ev('=TBILLPRICE("2026-01-01","2026-07-01",0.05)'), 100 * (1 - 0.05 * 181 / 360), 1e-9);
    approx(ev('=TBILLYIELD("2026-01-01","2026-07-01",97.4861111111)'), (100 - 97.4861111111) / 97.4861111111 * 360 / 181, 1e-9);
    // Excel documentation examples
    approx(ev('=PRICE("2008-02-15","2017-11-15",0.0575,0.065,100,2,0)'), 94.63436108, 1e-5);
    approx(ev('=YIELD("2008-02-15","2017-11-15",0.0575,94.63436108,100,2,0)'), 0.065, 1e-6);
    approx(ev('=DURATION("2008-01-01","2016-01-01",0.08,0.09,2,1)'), 5.9937749555, 1e-6);
    approx(ev('=MDURATION("2008-01-01","2016-01-01",0.08,0.09,2,1)'), 5.7356698139, 1e-6);
    assert.equal(ev('=COUPNUM("2008-02-15","2017-11-15",2,0)'), 20);
    assert.equal(ev('=COUPNCD("2008-02-15","2017-11-15",2,0)'), '2008-05-15');
    assert.equal(ev('=COUPPCD("2008-02-15","2017-11-15",2,0)'), '2007-11-15');
    assert.equal(ev('=COUPDAYBS("2008-02-15","2017-11-15",2,0)'), 90);
    assert.equal(ev('=COUPDAYS("2008-02-15","2017-11-15",2,0)'), 180);
    assert.equal(ev('=COUPDAYSNC("2008-02-15","2017-11-15",2,0)'), 90);
    approx(ev('=ACCRINT("2026-01-01","2026-07-01","2026-04-01",0.1,1000,2,3)'), 1000 * 0.1 * 90 / 365, 1e-6);
  });
});

describe('math and information functions', () => {
  it('evaluates new math functions', () => {
    assert.equal(ev('=SINH(0)'), 0);
    assert.equal(ev('=COSH(0)'), 1);
    assert.equal(ev('=TANH(0)'), 0);
    approx(ev('=ASINH(1)'), Math.asinh(1), 1e-12);
    assert.equal(ev('=ACOSH(1)'), 0);
    assert.equal(ev('=SEC(0)'), 1);
    approx(ev('=SQRTPI(1)'), Math.sqrt(Math.PI), 1e-12);
    assert.equal(ev('=SUMX2MY2({1,2},{3,4})'), -20);
    assert.equal(ev('=SUMX2PY2({1,2},{3,4})'), 30);
    assert.equal(ev('=SUMXMY2({1,2},{3,4})'), 8);
    assert.equal(ev('=SERIESSUM(2,0,1,{1,1,1})'), 7);
    approx(ev('=MULTINOMIAL(2,2,2)'), 90, 1e-9);
    assert.equal(ev('=FACTDOUBLE(6)'), 48);
    assert.equal(ev('=FACTDOUBLE(7)'), 105);
    assert.equal(ev('=COMBINA(4,2)'), 10);
    assert.equal(ev('=ARABIC("XIV")'), 14);
    assert.equal(ev('=ROMAN(2026)'), 'MMXXVI');
    assert.equal(ev('=BASE(255,16)'), 'FF');
    assert.equal(ev('=DECIMAL("FF",16)'), 255);
    assert.equal(ev('=BITAND(6,3)'), 2);
    assert.equal(ev('=BITOR(6,3)'), 7);
    assert.equal(ev('=BITXOR(6,3)'), 5);
    assert.equal(ev('=BITLSHIFT(1,4)'), 16);
    assert.equal(ev('=BITRSHIFT(16,2)'), 4);
    assert.equal(ev('=CEILING.MATH(-4.1)'), -4);
    assert.equal(ev('=FLOOR.MATH(-4.1)'), -5);
    assert.equal(ev('=CEILING.PRECISE(4.1,2)'), 6);
    assert.equal(ev('=FLOOR.PRECISE(4.9,2)'), 4);
    assert.equal(ev('=ISO.CEILING(-4.1)'), -4);
    assert.equal(ev('=AGGREGATE(9,6,{1,2,#DIV/0!,3})'), 6);
    assert.equal(ev('=AGGREGATE(1,6,{2,4,#VALUE!})'), 3);
    assert.equal(ev('=SUBTOTAL(9,A1:A4)'), 90);
    assert.equal(ev('=SUBTOTAL(109,A1:A4)'), 70); // row 2 hidden
  });
  it('evaluates information functions', () => {
    assert.equal(ev('=ISERR(NA())'), false);
    assert.equal(ev('=ISERR(1/0)'), true);
    assert.equal(ev('=ISFORMULA(C1)'), true);
    assert.equal(ev('=ISFORMULA(A1)'), false);
    assert.equal(ev('=ISREF(A1)'), true);
    assert.equal(ev('=ISREF(5)'), false);
    assert.equal(ev('=ISNONTEXT(A1)'), true);
    assert.equal(ev('=ISEVEN(4)'), true);
    assert.equal(ev('=ISODD(4)'), false);
    assert.equal(ev('=ERROR.TYPE(NA())'), 7);
    assert.equal(ev('=ERROR.TYPE(1/0)'), 2);
    assert.equal(ev('=CELL("row",B2)'), 2);
    assert.equal(ev('=CELL("col",B2)'), 2);
    assert.equal(ev('=CELL("address",B2)'), '$B$2');
    assert.equal(ev('=CELL("type",B1)'), 'l');
    assert.equal(ev('=SHEET()'), 1);
    assert.equal(ev('=SHEETS()'), 2);
  });
});

describe('database functions', () => {
  it('evaluates D-functions against criteria ranges', () => {
    assert.equal(ev('=DSUM(D1:E4,"Qty",G1:H2)'), 30);
    assert.equal(ev('=DAVERAGE(D1:E4,"Qty",G1:H2)'), 30);
    assert.equal(ev('=DCOUNT(D1:E4,"Qty",G1:H2)'), 1);
    assert.equal(ev('=DCOUNTA(D1:E4,"Fruit",G1:H2)'), 1);
    assert.equal(ev('=DMAX(D1:E4,2,G1:H2)'), 30);
    assert.equal(ev('=DMIN(D1:E4,2,G1:H2)'), 30);
    assert.equal(ev('=DGET(D1:E4,"Qty",G1:H2)'), 30);
    assert.equal(ev('=DPRODUCT(D1:E4,"Qty",G1:H2)'), 30);
  });
});

describe('engineering functions', () => {
  it('converts units and bases', () => {
    assert.equal(ev('=CONVERT(1,"km","m")'), 1000);
    assert.equal(ev('=CONVERT(100,"C","F")'), 212);
    assert.equal(ev('=CONVERT(32,"F","K")'), 273.15);
    approx(ev('=CONVERT(1,"lbm","kg")'), 0.45359237, 1e-9);
    assert.equal(ev('=CONVERT(2,"hr","min")'), 120);
    assert.equal(ev('=BIN2DEC(1010)'), 10);
    assert.equal(ev('=DEC2BIN(10)'), '1010');
    assert.equal(ev('=DEC2BIN(-1)'), '1111111111');
    assert.equal(ev('=BIN2DEC("1111111111")'), -1);
    assert.equal(ev('=HEX2DEC("FF")'), 255);
    assert.equal(ev('=DEC2HEX(255)'), 'FF');
    assert.equal(ev('=OCT2DEC(17)'), 15);
    assert.equal(ev('=DEC2OCT(15)'), '17');
    assert.equal(ev('=BIN2HEX(11111111)'), 'FF');
    assert.equal(ev('=HEX2BIN("FF")'), '11111111');
    assert.equal(ev('=OCT2HEX(377)'), 'FF');
    assert.equal(ev('=HEX2OCT("FF")'), '377');
    assert.equal(ev('=BIN2OCT(1111)'), '17');
    assert.equal(ev('=OCT2BIN(17)'), '1111');
  });
  it('evaluates complex and error functions', () => {
    assert.equal(ev('=COMPLEX(3,4)'), '3+4i');
    assert.equal(ev('=IMABS("3+4i")'), 5);
    assert.equal(ev('=IMREAL("3+4i")'), 3);
    assert.equal(ev('=IMAGINARY("3+4i")'), 4);
    approx(ev('=IMARGUMENT("1+i")'), Math.PI / 4, 1e-12);
    assert.equal(ev('=IMCONJUGATE("3+4i")'), '3-4i');
    assert.equal(ev('=IMSUM("3+4i","1-2i")'), '4+2i');
    assert.equal(ev('=IMSUB("3+4i","1-2i")'), '2+6i');
    assert.equal(ev('=IMPRODUCT("1+2i","3+4i")'), '-5+10i');
    assert.equal(ev('=IMDIV("1+2i","3+4i")'), '0.44+0.08i');
    assert.equal(ev('=IMPOWER("1+i",2)'), '2i');
    assert.equal(ev('=IMSQRT("-1")'), 'i');
    assert.equal(ev('=IMEXP(0)'), '1');
    assert.equal(ev('=IMLN("1")'), '0');
    assert.equal(ev('=IMSIN(0)'), '0');
    assert.equal(ev('=IMCOS(0)'), '1');
    assert.equal(ev('=ERF(0)'), 0);
    assert.equal(ev('=ERFC(0)'), 1);
    approx(ev('=ERF(1)'), 0.8427007929497149, 1e-6);
    assert.equal(ev('=DELTA(5,5)'), 1);
    assert.equal(ev('=GESTEP(5,3)'), 1);
    assert.equal(ev('=GESTEP(2,3)'), 0);
  });
});
