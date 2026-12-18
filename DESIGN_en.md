# Design Overview

[中文](./DESIGN.md) | [English](./DESIGN_en.md)

Applications access the environment through public `lite-*.mjs` facades. Each facade uses the native implementation by default. Tests can switch to an in-memory environment while production logic continues to use the same entry point. Tests restore facade state when they finish.

The respective facades manage in-memory Git, command dispatch, HTTP routing, and virtual timers. Public facades ship with TypeScript declarations. See [FEATURE.md](FEATURE.md) for interfaces and limits.
