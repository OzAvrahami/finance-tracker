'use strict';

const test=require('node:test');
const verifyHistoricalMove=require('./helpers/historicalIncomeMove');

test('historical receipt correction moves both month deltas atomically',()=>verifyHistoricalMove('0.00'));
