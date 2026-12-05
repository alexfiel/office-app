import { test } from "node:test"
import assert from "node:assert/strict"
import { fitScale, topWithRest, updatedLabel, wrapIndex } from "./tv-slides"

test("wrapIndex loops both ways", () => {
  assert.equal(wrapIndex(5, 1, 6), 0)
  assert.equal(wrapIndex(0, -1, 6), 5)
  assert.equal(wrapIndex(2, 1, 6), 3)
  assert.equal(wrapIndex(0, 1, 0), 0)
})

test("updatedLabel", () => {
  assert.equal(updatedLabel(20_000), "updated just now")
  assert.equal(updatedLabel(3 * 60_000), "updated 3 min ago")
  assert.equal(updatedLabel(125 * 60_000), "updated 2 h ago")
  assert.equal(updatedLabel(-5), "updated just now")
})

test("fitScale keeps 16:9 inside the screen", () => {
  assert.equal(fitScale(1920, 1080), 1.5)
  assert.equal(fitScale(960, 540), 0.75)
  assert.equal(fitScale(1920, 1200), 1.5)
  assert.equal(fitScale(0, 0), 1)
})

test("topWithRest folds the tail", () => {
  assert.deepEqual(topWithRest([1, 2, 3], 4), { shown: [1, 2, 3], rest: 0 })
  assert.deepEqual(topWithRest([1, 2, 3, 4, 5], 4), { shown: [1, 2, 3], rest: 2 })
})
