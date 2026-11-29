const crypto = require('node:crypto');

const STUDENT_IDS = Array.from({ length: 40 }, (_, index) => index + 1);
const GROUP_IDS = Array.from({ length: 8 }, (_, index) => index + 1);

function validateStudents(data) {
  if (!data || !Array.isArray(data.students)) return '学生名单格式无效';
  const ids = new Set();
  for (const student of data.students) {
    if (!student || !Number.isSafeInteger(student.id) || student.id <= 0) return '学号必须为正整数';
    if (ids.has(student.id)) return `学号 ${student.id} 重复，请使用唯一学号`;
    ids.add(student.id);
    if (typeof student.name !== 'string' || !student.name.trim()) return `学号 ${student.id} 缺少姓名`;
    if (!['', 'male', 'female'].includes(student.gender)) return `学号 ${student.id} 的性别无效`;
  }
  return '';
}

function normalizePool(pool, studentIds) {
  const values = new Set(Array.isArray(pool) ? pool : studentIds);
  return studentIds.filter((id) => values.has(id));
}

function createDefaultProfile(studentIds = STUDENT_IDS) {
  return {
    version: 1,
    binding: null,
    storage: 'local',
    location: '',
    pool: [...studentIds],
    rosterIds: [...studentIds],
    drawn: [],
    settings: { excludeDrawn: true, allowRepeat: false },
    history: [],
  };
}

function normalizeProfile(raw, studentIds = Array.isArray(raw?.rosterIds) ? raw.rosterIds : STUDENT_IDS) {
  const ids = [...new Set(studentIds)].filter(id => Number.isSafeInteger(id) && id > 0).sort((a, b) => a - b);
  const allowedIds = new Set(ids);
  const defaults = createDefaultProfile(ids);
  if (!raw || typeof raw !== 'object') return defaults;
  const previousIds = Array.isArray(raw.rosterIds) ? raw.rosterIds : STUDENT_IDS;
  const rosterChanged = JSON.stringify(previousIds) !== JSON.stringify(ids);
  const history = Array.isArray(raw.history) ? raw.history.filter((entry) => entry && (entry.kind === 'students' || entry.kind === 'groups')).slice(0, 100).map((entry) => ({
    id: String(entry.id || crypto.randomUUID()),
    at: String(entry.at || new Date().toISOString()),
    kind: entry.kind,
    students: Array.isArray(entry.students) ? entry.students.filter((student) => student && Number.isInteger(student.id) && typeof student.name === 'string') : [],
    groups: Array.isArray(entry.groups) ? entry.groups.filter((group) => Number.isInteger(group) && group >= 1 && group <= 8) : [],
  })) : [];
  return {
    ...defaults,
    binding: raw.binding && raw.binding.volumeLabel && raw.binding.serialNumber ? {
      volumeLabel: String(raw.binding.volumeLabel),
      serialNumber: String(raw.binding.serialNumber),
    } : null,
    storage: raw.storage === 'usb' ? 'usb' : 'local',
    location: String(raw.location || ''),
    pool: rosterChanged ? [...ids] : normalizePool(raw.pool, ids),
    drawn: !rosterChanged && Array.isArray(raw.drawn) ? raw.drawn.filter((id) => allowedIds.has(id)) : [],
    settings: {
      excludeDrawn: raw.settings?.excludeDrawn !== false,
      allowRepeat: raw.settings?.allowRepeat === true,
    },
    history,
  };
}

function randomIndex(length, rng = Math.random) {
  return Math.floor(rng() * length);
}

function sampleUnique(values, count, rng = Math.random) {
  const pool = [...values];
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const target = randomIndex(index + 1, rng);
    [pool[index], pool[target]] = [pool[target], pool[index]];
  }
  return pool.slice(0, Math.max(0, count));
}

function sampleWithReplacement(values, count, rng = Math.random) {
  return Array.from({ length: Math.max(0, count) }, () => values[randomIndex(values.length, rng)]);
}

function drawStudents(profile, allStudents, count, filter = 'all', rng = Math.random) {
  if (!allStudents.length) return { error: '学生名单为空，请先在名单设置中添加学生' };
  const current = normalizeProfile(profile, allStudents.map(student => student.id));
  const studentMap = new Map(allStudents.map((student) => [student.id, student]));
  let eligible = current.pool.filter((id) => {
    const student = studentMap.get(id);
    if (!student) return false;
    if (filter === 'male' || filter === 'female') return student.gender === filter;
    return true;
  });
  if (current.settings.excludeDrawn && !current.settings.allowRepeat) {
    const drawn = new Set(current.drawn);
    eligible = eligible.filter((id) => !drawn.has(id));
  }
  if (!eligible.length) {
    return { error: filter === 'all' ? '参与抽签的人选已全部抽完，可一键重置已抽记录' : '当前性别暂无可抽取人选，请先补充性别或换用全部人选' };
  }
  const requested = Math.max(1, Math.min(allStudents.length, Math.trunc(Number(count)) || 1));
  const selectedIds = current.settings.allowRepeat
    ? sampleWithReplacement(eligible, requested, rng)
    : sampleUnique(eligible, Math.min(requested, eligible.length), rng);
  const selected = selectedIds.map((id) => studentMap.get(id)).filter(Boolean).map((student) => ({ ...student }));
  const entry = { id: crypto.randomUUID(), at: new Date().toISOString(), kind: 'students', students: selected, groups: [] };
  const next = { ...current, history: [entry, ...current.history].slice(0, 100) };
  if (current.settings.excludeDrawn && !current.settings.allowRepeat) {
    next.drawn = [...new Set([...current.drawn, ...selectedIds])];
  }
  return { profile: next, result: entry };
}

function drawGroups(profile, count, rng = Math.random) {
  const current = normalizeProfile(profile);
  const requested = Math.max(1, Math.min(8, Math.trunc(Number(count)) || 1));
  const groups = sampleUnique(GROUP_IDS, requested, rng);
  const entry = { id: crypto.randomUUID(), at: new Date().toISOString(), kind: 'groups', students: [], groups };
  return { profile: { ...current, history: [entry, ...current.history].slice(0, 100) }, result: entry };
}

function updatePool(profile, pool) {
  const current = normalizeProfile(profile);
  return { ...current, pool: normalizePool(pool, current.rosterIds) };
}

function updateSettings(profile, settings) {
  const current = normalizeProfile(profile);
  return {
    ...current,
    settings: {
      excludeDrawn: settings?.excludeDrawn !== false,
      allowRepeat: settings?.allowRepeat === true,
    },
  };
}

module.exports = {
  STUDENT_IDS,
  GROUP_IDS,
  validateStudents,
  createDefaultProfile,
  normalizeProfile,
  drawStudents,
  drawGroups,
  updatePool,
  updateSettings,
  sampleUnique,
};
