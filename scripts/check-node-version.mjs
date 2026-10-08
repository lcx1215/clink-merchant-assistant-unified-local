#!/usr/bin/env node

const minimum = [20, 19, 0];
const current = process.versions.node.split('.').map(Number);
const supported = compareVersions(current, minimum) >= 0;

if (!supported) {
  console.error(`Node >=${minimum.join('.')} is required; current version is ${process.versions.node}.`);
  process.exit(1);
}

console.log(`Node ${process.versions.node} satisfies >=${minimum.join('.')}.`);

function compareVersions(left, right) {
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] || 0) - (right[index] || 0);
    if (difference !== 0) return difference;
  }
  return 0;
}
