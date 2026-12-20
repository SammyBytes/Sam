# graph

Everything specific to drawing flows with Solid Flow. Today it holds only the
theme (`flow-theme.css`) that maps Solid Flow's `--xy-*` variables onto the
design tokens, so the canvas follows light and dark with no extra code.

Node components and the kind-to-component registry arrive with the plan view.

## What it does not do

- It does not read files or talk to `sam`; it only draws what it is given.
