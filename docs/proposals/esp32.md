# Proposal: compile a flow to C for the ESP32

**Status: idea, not planned. Nothing here is implemented or measured.**
Decided: the target is the ESP32-WROOT, and it uses cloud providers only. No model runs on the device.

## 1. Problem

A device that reads a sensor and needs a judgement has to send the reading to a server that runs Sam. That server is one
more thing to buy, power and keep up. The flow is small enough to run on the device and call the provider itself.

## 2. How it would be used

```sam
edition "2027"

provider Cloud {
  protocol: "openai-compatible",
  base_url: env("CLOUD_BASE_URL"),
  api_key: env("CLOUD_API_KEY"),
  strict_schema: true
}

schema Verdict {
  level: "normal" | "watch" | "alarm",
  reason: string
}

agent Judge {
  provider: Cloud,
  model: env("CLOUD_MODEL"),
  system_prompt: "You judge a cold room reading. Answer in one short sentence.",
  max_tokens: 200,
  timeout: 20s
}

flow main(celsius: number, minutesOpen: number) {
  if (celsius < 5) {
    return "normal"
  }
  return use Judge<Verdict>(`Temperature ${celsius} C, door open for ${minutesOpen} minutes.`)
}
```

```bash
sam build --target esp32 coldroom.sb --out firmware/components/coldroom
```

This writes an ESP-IDF component. Reading the sensor and acting on the answer stay in the user's C:

```c
coldroom_result_t result = coldroom_main(celsius, minutes_open);
if (result.ok && result.verdict.level == COLDROOM_ALARM) gpio_set_level(SIREN, 1);
```

The `if` runs on the chip, so a normal reading costs no network and no tokens.

`env()` values are read from the device's storage (NVS), never written into the generated source.

## 3. What the first version takes

| Takes | Refused at `sam build` |
| --- | --- |
| `schema`: `string`, `number`, `boolean`, enums, lists with a stated maximum | `runner:` agents (`claude`, `opencode`, `antigravity`) |
| `provider` and HTTP agents | `check`, `vcs`, `forge`, `document`, `publish` |
| `api` / `call` | `mcp`, capabilities, `approve`, `file()` |
| `let`, `if`, `return`, comparisons, templates, other flows | parallel `for` |
| bounded `loop`, `for` over a list | |

Refusing is a compile error naming the construct. Nothing is silently dropped.

## 4. Design

- A second backend over [`ir`](../../packages/compiler/src/ir/SPEC.md), which already decides what runs and where each
  `return` goes. Declarations are not lowered yet: the backend reads them from the AST.
- A small hand-written C runtime (`samrt`) on ESP-IDF: `esp_http_client`, TLS with the certificate bundle, cJSON, and
  validation of each answer against its schema. It replaces the TypeScript runtime for the subset above only.
- The same `.sb` must give the same result under `sam run`. Shared cases run both.

## 5. Limits of the chip

The WROOT has 520 KB of SRAM, shared with Wi-Fi, and usually no PSRAM. So:

- one request at a time;
- every string, list and response has a maximum size, fixed at build time, and going over it is an error;
- an `api` response must be small. A large one, such as a GitHub search, needs a server that trims it, or a streaming
  parser later.

## 6. Security

- The provider key lives on a device that someone can take. Require flash encryption for real use, give each device its
  own key, and set a spending limit at the provider.
- `https` only, with certificate checks. No redirects, as in Sam today.
- Sensor values and responses are untrusted data. The C code, not the model, should hold any safety limit.
- The device enforces a maximum of model calls per day, so a faulty sensor cannot spend without end.

## 7. Order of work

1. Spike, by hand: on a WROOT, one TLS request to a provider and one validated answer. Record free heap and time. Stop
   here if it does not fit.
2. `samrt` with `provider` agents and schemas.
3. The C backend for the flow subset.
4. `api`.

## 8. Open questions

- ESP-IDF only, or Arduino too?
- Should a failed call be retried on the device, or reported to the user's C?
- How is a build's subset tested in CI without the board?
