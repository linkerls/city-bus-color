import { queuePoint, stopPoint, transferPoint, type Frame, type Point } from './board'
import type { Dispatch, Level } from './rules'

type Leg = { from: Point; to: Point; start: number; end: number }
type Boarding = { station: 0 | 1; position: number; start: number; end: number }

export function animateDispatch(level: Level, dispatch: Dispatch, origin: Point) {
  const legs: Leg[] = []
  const boardings: Boarding[] = []
  let position = origin
  let time = 0

  function drive(to: Point, duration: number) {
    legs.push({ from: position, to, start: time, end: time + duration })
    position = to
    time += duration
  }

  drive({ x: 56, y: position.y }, 80)
  drive({ x: 56, y: 179 }, 80)
  for (const stop of dispatch.stops) {
    drive(stopPoint(stop.station), 110)
    for (let index = 0; index < stop.count; index++) {
      boardings.push({ station: stop.station, position: index, start: time + index * 48, end: time + index * 48 + 133 })
    }
    time += stop.count ? (stop.count - 1) * 48 + 133 : 30
  }
  const departure = time
  if (dispatch.returnSlot === null) {
    drive({ x: 520, y: 179 }, 210)
  } else {
    const destination = transferPoint(dispatch.returnSlot, level.transferCapacity)
    drive({ x: 56, y: 179 }, 85)
    drive({ x: 56, y: destination.y }, 60)
    drive(destination, 115)
  }

  function frame(elapsed: number): Frame {
    const leg = legs.find(item => elapsed <= item.end)
    const progress = leg ? Math.max(0, (elapsed - leg.start) / (leg.end - leg.start)) : 1
    const point = leg ? {
      x: leg.from.x + (leg.to.x - leg.from.x) * progress,
      y: leg.from.y + (leg.to.y - leg.from.y) * progress,
    } : position
    const removed: Frame['removed'] = [0, 0]
    const riders: Frame['riders'] = []
    let boarded = 0
    for (const rider of boardings) {
      if (elapsed < rider.start) continue
      removed[rider.station]++
      if (elapsed >= rider.end) {
        boarded++
      } else {
        riders.push({
          from: queuePoint(rider.station, rider.position),
          progress: (elapsed - rider.start) / (rider.end - rider.start),
          color: dispatch.candidate.vehicle.color,
        })
      }
    }
    const pulse = dispatch.returnSlot === null && elapsed >= departure
      ? 1 + Math.sin(Math.PI * Math.min(1, (elapsed - departure) / 110)) * 0.12 : 1
    return { point, removed, riders, remaining: dispatch.candidate.remaining - boarded, scale: pulse }
  }

  return {
    duration: time,
    frame,
    sounds: [
      ...boardings.map(rider => ({ at: rider.end, type: 'board' as const })),
      ...(dispatch.returnSlot === null ? [{ at: departure + 54, type: 'depart' as const }] : []),
    ],
  }
}
