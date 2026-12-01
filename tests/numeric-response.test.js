import test from 'node:test';
import assert from 'node:assert/strict';
import { validSatResponse, gradeSatResponse } from '../numeric-response.js';

test('SAT response syntax and character limits', () => {
  for (const value of ['0', '12.3', '.5', '7/2', '-.33', '-12.3']) assert.equal(validSatResponse(value), true, value);
  for (const value of ['', '1 1/2', '12.345', '-12.345', '1/0', '1.', '+2', '1,000']) assert.equal(validSatResponse(value), false, value);
});

test('grades exact comma-separated official alternatives', () => {
  assert.equal(gradeSatResponse('1/2, 0.5, 2/4', '.5'), true);
  assert.equal(gradeSatResponse('1/2, 0.5', '0.50'), true);
  assert.equal(gradeSatResponse('1/2, 1/3', '.33'), false);
});

test('grades decimal rounding or truncation for long official values', () => {
  assert.equal(gradeSatResponse('1/3', '.333'), true);
  assert.equal(gradeSatResponse('1/3', '.3333'), true);
  assert.equal(gradeSatResponse('1/3', '.334'), false);
  assert.equal(gradeSatResponse('12.3456', '12.34'), true);
  assert.equal(gradeSatResponse('12.3456', '12.35'), true);
  assert.equal(gradeSatResponse('12.3456', '12.3'), false);
  assert.equal(gradeSatResponse('-.333333', '-.33'), true);
});
