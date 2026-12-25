---
date: 2026-12-25
status: active
---

# Free Ride starts as a flat road, with a gradient and optional held watts

## Context

A **Free Ride** did not react to the rider. It sent the **Trainer** nothing at Start, but the trainer was already in ERG: the **Control Probe** ends every connect with Set Target Power (current watts, or 100 W), and a **Workout** leaves its last target behind. The control showed the ERG target as "Off" while the trainer held one. A recorded **Free Ride** on 2026-12-25 stayed near 110 W while cadence went from 67 to 88 rpm.

The D100 does simulate a road. In the **Open Step** of the 2026-11-17 FTP test, trainer power rose from 218 W at 75–79 rpm to 278 W at 85–89 rpm.

## Decision

- **Start**: a **Free Ride** puts the trainer in indoor-bike simulation at 0%. Watts follow cadence and gearing.
- **Gradient**: buttons and ↑/↓ change it by 0.5% or 1%, from −5% to 15%. Flat (or R) returns to 0%.
- **Hold watts** (button or H) switches to ERG at the current **Live Power**, rounded to 5 W, with the same ±5 / ±25 W steps as before. **Back to gradient** (or H) lets go and returns to the gradient from before the hold.
- **Continue as Free Ride** still holds the step's target, so the resistance does not jump when a plan ends. The rider can now let go. Leaving from an **Open Step** carries on as a flat road.
- **Rejected gradient**: the ride goes on and the control says the resistance has not changed. An **Open Step** still pauses, because there the plan depends on it.
- **Reconnect**: when trainer control comes back during a ride, the current target or gradient is sent again. The probe would otherwise leave the trainer in ERG. This also covers Workouts.
- **What is stored**: letting go leaves one point with no watts in `targetPowerProfile`, so the Target line stops there. The gradient is kept for crash recovery (`freeRideGradePercent`), but not on the **Activity**.

## Alternatives considered

- **Raise the ERG target as power rises**: the trainer would chase its own output. FTMS already has a mode for this.
- **Resistance level (FTMS 0x04)**: its scale differs per trainer, and the D100 has not been tried with it. Simulation is proven on it.
- **Flat road without a gradient control**: a bike with a single cog, or one that runs out of gears, would have no way to add resistance.
- **Stop probing with Set Target Power on connect**: the probe is how the app knows ERG works. Sending the ride's own command after it is enough.
- **Store the gradient on the Activity**: no review number uses it.

## Consequences

- Replaces the **Free Ride targets** part of [ride-intensity-and-free-ride-targets](./2026-11-04-ride-intensity-and-free-ride-targets.md): a Free Ride no longer starts without a command, and a target can be switched off.
- Published D100 specs give a 6% maximum simulated grade. The app does not know a trainer's limit, so steeper settings may feel the same or be rejected.
- Rider weight is not part of FTMS simulation parameters, so the same gradient can feel different on another trainer.
- Checked with unit tests and in the app against a simulated FTMS trainer. Gradients other than 0% have not been ridden on a real D100.
