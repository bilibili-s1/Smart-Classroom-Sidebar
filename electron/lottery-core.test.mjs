import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  validateStudents,
  createDefaultProfile,
  drawStudents,
  drawGroups,
  updatePool,
  updateSettings,
  sampleUnique,
} = require('./lottery-core.cjs');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'students.json'), 'utf8'));
const students = data.students.map((student, index) => ({ ...student, gender: index === 0 ? 'male' : index === 1 ? 'female' : '' }));
const deterministic = () => 0.25;

test('40 人名单顺序和学号连续校验通过', () => {
  assert.equal(data.students.length, 40);
  assert.equal(data.students[0].name, '于骏楠');
  assert.equal(data.students[39].name, '薛康媞');
  assert.equal(validateStudents(data), '');
});

test('名单人数或学号异常时给出明确错误', () => {
  const fewer = { students: data.students.slice(0, 39) };
  assert.match(validateStudents(fewer), /40/);
  const broken = structuredClone(data);
  broken.students[4].id = 6;
  assert.match(validateStudents(broken), /学号不连续/);
});

test('单抽与多人抽取不重复并记录已抽', () => {
  const profile = createDefaultProfile();
  const one = drawStudents(profile, students, 1, 'all', deterministic);
  assert.equal(one.result.students.length, 1);
  assert.equal(one.profile.drawn.length, 1);
  const multiple = drawStudents(profile, students, 5, 'all', deterministic);
  assert.equal(multiple.result.students.length, 5);
  assert.equal(new Set(multiple.result.students.map((item) => item.id)).size, 5);
});

test('已抽排除生效，抽完提示，可在重置后继续', () => {
  const profile = { ...createDefaultProfile(), drawn: Array.from({ length: 40 }, (_, index) => index + 1) };
  const result = drawStudents(profile, students, 1);
  assert.match(result.error, /全部抽完/);
  const reset = { ...profile, drawn: [] };
  assert.ok(drawStudents(reset, students, 1).profile);
});

test('允许重复时可在一次抽取中产生同号', () => {
  const profile = updateSettings(createDefaultProfile(), { allowRepeat: true, excludeDrawn: false });
  const result = drawStudents(profile, students, 8, 'all', () => 0);
  assert.equal(result.result.students.length, 8);
  assert.equal(new Set(result.result.students.map((item) => item.id)).size, 1);
});

test('性别筛选只抽取对应数据，其他性别无数据时返回提示', () => {
  const profile = createDefaultProfile();
  const boy = drawStudents(profile, students, 1, 'male', deterministic);
  assert.equal(boy.result.students[0].id, 1);
  const girls = drawStudents(profile, students, 1, 'female', deterministic);
  assert.equal(girls.result.students[0].id, 2);
  const empty = drawStudents(profile, students.map((item) => ({ ...item, gender: '' })), 1, 'male');
  assert.match(empty.error, /性别/);
});

test('自定义人选池持久化到档案，小组从 8 组抽取', () => {
  const profile = updatePool(createDefaultProfile(), [3, 9, 20]);
  assert.deepEqual(profile.pool, [3, 9, 20]);
  const sampled = sampleUnique([1, 2, 3, 4, 5], 3, deterministic);
  assert.equal(sampled.length, 3);
  assert.equal(new Set(sampled).size, 3);
  sampled.forEach((item) => assert.ok([1, 2, 3, 4, 5].includes(item)));
  const groups = drawGroups(profile, 2, deterministic);
  assert.equal(groups.result.groups.length, 2);
  assert.equal(new Set(groups.result.groups).size, 2);
  assert.equal(groups.profile.history[0].kind, 'groups');
});
