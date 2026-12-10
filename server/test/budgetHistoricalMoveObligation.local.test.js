'use strict';

const test=require('node:test');
const verifyHistoricalMove=require('./helpers/historicalIncomeMove');

test('historical receipt correction preserves consumed allocations and records the unsupported amount',()=>verifyHistoricalMove('80.00'));
