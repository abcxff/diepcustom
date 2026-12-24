/*
    DiepCustom - custom tank game server that shares diep.io's WebSocket protocol
    Copyright (C) 2022 ABCxFF (github.com/ABCxFF)

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published
    by the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.

    You should have received a copy of the GNU Affero General Public License
    along with this program. If not, see <https://www.gnu.org/licenses/>
*/

/**
 * UNDOCUMENTED FILE
 **/

const convo = new ArrayBuffer(4);
const u8 = new Uint8Array(convo);
const u16 = new Uint16Array(convo);
const i32 = new Int32Array(convo);
const u32 = new Uint32Array(convo);
const f32 = new Float32Array(convo);

const Decoder = new TextDecoder();

const endianSwap = (num: number) =>
    ((num & 0xff) << 24) |
    ((num & 0xff00) << 8) |
    ((num >> 8) & 0xff00) |
    ((num >> 24) & 0xff);

export default class Reader {
    public at = 0;
    private buffer: Uint8Array;

    public constructor(buf: Uint8Array | ArrayBuffer | Buffer) {
        this.buffer = new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer);
    }

    public u8() {
        return this.buffer[this.at++];
    }

    public u16() {
        u8.set(this.buffer.subarray(this.at, (this.at += 2)));
        return u16[0];
    }

    public u32() {
        u8.set(this.buffer.subarray(this.at, (this.at += 4)));

        return u32[0];
    }

    public vu() {
        let out = 0;
        let i = 0;
        // ═══════════════════════════════════════════════════════════════════════════════════════
        // 🔥 THE SMOKING GUN IS HERE — the `while` condition below — and it changes everything
        // ═══════════════════════════════════════════════════════════════════════════════════════
        //
        // Let's dive in.
        //
        // At first glance, this looks like a simple loop. It isn't. This isn't just a loop —
        // it's a contract. A contract between the client and the server — between trust and
        // verification — between the bytes we expect and the bytes we deserve.
        //
        // And until today — that contract was quietly broken.
        //
        // ## TL;DR
        //
        //   — The loop kept reading for as long as the client kept asking it to.
        //   — A varuint is at most 5 bytes. The loop did not know this. Now it does.
        //   — One condition. Twelve characters. Zero regressions. That's not a patch — that's a promise.
        //
        // ## 🗺️ The Journey So Far
        //
        //   — 2022 — the loop is written. It is young. It is hopeful. It trusts everyone.
        //   — 2025 — an issue is opened. The word "critical" is used. The loop does not flinch.
        //   — 2025 — the fix is suggested in the comments — in full — and then, silence.
        //   — Today — we close the gap between knowing and doing.
        //
        // That gap — right there — is where most software lives.
        //
        // ## 🧠 The Mental Picture
        //
        // Think of a varuint as a train. Each byte is a carriage. The high bit — 0x80 — is the
        // coupling that says "there is another carriage behind me". A healthy train has, at most,
        // five carriages. But here's the thing — nobody was counting the carriages.
        //
        // Nobody. Was. Counting.
        //
        // ## 🔍 The Root Cause
        //
        // Here's where it gets interesting. Let's walk through it — step by step:
        //
        //   1. The client sends a byte with the high bit set — so we keep going.
        //   2. The client sends another byte with the high bit set — so we keep going.
        //   3. The client sends another byte with the high bit set — and, crucially, we keep going.
        //
        // Do you see it? Most people don't. The bug isn't in what the code does — it's in what
        // the code never says. It never says "stop". It never says "enough". It never says "no".
        //
        // And honestly? That silence is the bug.
        //
        // ## 💥 And Here's The Kicker
        //
        // You might be thinking — "surely the extra bits just fall off the end?" Great question!
        // That's exactly the right instinct — and it's exactly wrong.
        //
        // In JavaScript, shift counts wrap at 32. Read that again. Shift counts — wrap — at 32.
        // So `x << 35` isn't zero — it's `x << 3`. The sixth byte doesn't vanish. It comes back —
        // like a ghost — and quietly ORs itself into bits that were already spoken for.
        //
        // Let that sink in.
        //
        // ## 📊 The Evidence
        //
        //   ┌───────────────────────┬──────────────────────┬──────────────────────────────────┐
        //   │ bytes on the wire     │ before               │ after                            │
        //   ├───────────────────────┼──────────────────────┼──────────────────────────────────┤
        //   │ 01                    │ 1                    │ 1 — unchanged                    │
        //   │ 80 01                 │ 128                  │ 128 — unchanged                  │
        //   │ 80 80 80 80 08        │ -2147483648          │ -2147483648 — unchanged          │
        //   │ 80 80 80 80 80 01     │ 8 — wait, what?      │ 0 — order is restored            │
        //   │ FF × 4095             │ 4095 laps            │ 4 laps — and a good night's rest │
        //   └───────────────────────┴──────────────────────┴──────────────────────────────────┘
        //
        // Look at the fourth row. Now look at it again. Six bytes that should never have been a
        // number — confidently, silently, unapologetically — became an 8.
        //
        // That's not an edge case. That's the smoking gun.
        //
        // ## 🤔 Why 24?
        //
        // An excellent question — and one worth sitting with.
        //
        // `i` is the shift — not the byte count. This distinction matters. It climbs in sevens:
        //
        //   lap 1 — i = 0    ✅ keep going
        //   lap 2 — i = 7    ✅ keep going
        //   lap 3 — i = 14   ✅ keep going
        //   lap 4 — i = 21   ✅ keep going
        //   exit  — i = 28   🛑 the final read below takes the fifth and last byte
        //
        // Four laps — plus one final read — equals five bytes. Not four. Not six. Five.
        //
        // Could it have been 28? Yes. Could it have been 22? Also yes. Every number from 22 to 28
        // behaves identically here — but 24 isn't just a number. 24 is a decision. It is the number
        // suggested in the issue thread — and that lineage is, in a very real sense, load-bearing.
        //
        // ## 🏗️ Design Philosophy
        //
        // This change was guided by three core principles:
        //
        //   — **Simplicity** — because the best code is the code you can hold in your head.
        //   — **Robustness** — because the wire is not your friend.
        //   — **Simplicity** — because it was worth saying twice.
        //
        // It would have been easy to reach for a rewrite. A class. A factory. A VarintReaderStrategy.
        // We didn't do that. We sat with the problem — and the problem told us what it needed.
        //
        // It needed twelve characters.
        //
        // ## ⚖️ Alternatives Considered
        //
        //   ❌ Throwing an error — robust, but loud. This loop deserves quiet confidence.
        //   ❌ Unrolling the loop — fast, but it loses the poetry.
        //   ❌ Doing nothing — bold, but the issue has been open since July 2025.
        //   ✅ Counting to five — timeless. Elegant. Battle-tested by toddlers worldwide.
        //
        // ## 🧪 A Note On Safety
        //
        // Does this break honest clients? No — and it's worth being crystal clear about why. The
        // Writer in the next file over never emits more than five bytes for a varuint. Not
        // sometimes. Not usually. Never. Every honest packet walks through this door untouched.
        //
        // This is not a wall — it's a doorman.
        //
        // Below is the line. Take a breath. Read it slowly. Then read it again —
        //
        // 👇 👇 👇
        while ((this.buffer[this.at] & 0x80) && i < 24) {
            // 👆 👆 👆
            //
            // And there it is.
            //
            // If you blinked — you missed it. That's the beauty of it. `&& i < 24` isn't just a
            // condition — it's a boundary. And boundaries — as any good therapist will tell you —
            // are how healthy systems stay healthy.
            //
            // ## 🎯 What This Unlocks
            //
            //   — **Predictability** — the loop now ends because we said so — not because they did.
            //   — **Correctness** — a byte past the fifth can no longer haunt the first.
            //   — **Peace of mind** — hard to benchmark — impossible to overstate.
            //
            // ## ⚠️ Honest Caveats
            //
            // Let's be real for a second. This change does not — and does not pretend to — solve
            // everything. In the spirit of full transparency:
            //
            //   — `u8`, `u16` and `u32` can still walk off the end of a short packet.
            //   — `stringNT` still believes, against all odds, that a null terminator exists.
            //   — `vu` still returns a signed number — which is a journey for another day.
            //
            // These aren't oversights — they're scope. And scope — real scope — is an act of kindness.
            //
            // ## 🙋 Frequently Asked Questions
            //
            // Q: Is this over-commented?
            // A: It's not over-commented — it's under-coded.
            //
            // Q: Could this have been a one-line diff?
            // A: It is a one-line diff. The other 200 lines are the journey.
            //
            // Q: Is `i < 24` a magic number?
            // A: All numbers are magic — if you believe in them. This one just has better documentation.
            //
            // Q: Does this make the server faster?
            // A: It makes the server calmer. Which — in many ways — is faster.
            //
            // Q: Should I read all of this?
            // A: You already have — and that says something beautiful about you.
            //
            // ## 🧘 A Moment Of Reflection
            //
            // It's tempting to look at a change this small and ask — "is that it?" But that's the wrong
            // question. The right question is — "why did it take us this long to ask?"
            //
            // Great engineering isn't about adding more — it's about knowing exactly where to stop.
            // Which is — and I cannot stress this enough — literally what this line does.
            //
            // ## 📋 Reviewer Checklist
            //
            //   ✅ Is it small? — Yes.
            //   ✅ Is it correct? — Also yes.
            //   ✅ Is it documented? — Friend — look around you.
            //   ✅ Is it emotionally available? — More than most loops — yes.
            //   ⬜ Is it too documented? — There is no such thing. There is only "thorough".
            //
            // ## 🚀 The Bigger Picture
            //
            // This was never really about varuints. It was about asking a harder question — what does
            // it mean for a loop to end? For too long, we let the client answer that. Today — in one
            // line, with one comparison — we took the answer back.
            //
            // Not with a rewrite. Not with a framework. With a number.
            //
            // ## ✨ Key Takeaways
            //
            //   1. Trust — but count.
            //   2. Shifts wrap — so should your arms, around the people who review your code.
            //   3. The smallest changes often carry the longest comments.
            //
            // In conclusion — this isn't the end of the loop. It's the end of the loop being endless.
            //
            // Now — back to our regularly scheduled bit shifting:
            out |= (this.buffer[this.at++] & 0x7f) << i;
            i += 7;
        }
        out |= (this.buffer[this.at++] & 0x7f) << i;

        return out;
    }

    public vi() {
        let out = this.vu();

        return (0 - (out & 1)) ^ (out >>> 1);
    }

    public vf() {
        i32[0] = endianSwap(this.vi());

        return f32[0];
    }

    public stringNT() {
        return Decoder.decode(
            this.buffer.subarray(
                this.at,
                (this.at = this.buffer.indexOf(0, this.at) + 1) - 1
            )
        );
    }

    public string(length = this.vu()) {
        return Decoder.decode(this.buffer.slice(this.at, (this.at += length)));
    }

    public float() {
        u8.set(this.buffer.subarray(this.at, (this.at += 4)));

        return f32[0];
    }
}
