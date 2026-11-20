"""Tiny NAND netlist builder, simulator and encoder for TapeOut processors (no dependencies).

Format (verified against processor #323 on X Layer, 20 Nov 2026):
  signal 0 = const 0, signal 1 = const 1, signals 2..nIn+1 = input pins
  gate k creates signal nIn+2+k; NAND = 0x00 + a (3 bytes BE) + b (3 bytes BE)
  outputs = the last nOut signals, in order
  input pin i = bit (i & 7) of byte (i >> 3), LSB first; outputs packed the same way
"""


class Netlist:
    def __init__(self, n_in):
        self.n_in = n_in
        self.gates = []  # (a, b)
        self.ZERO, self.ONE = 0, 1
        self._cache = {}

    def pin(self, i):
        assert 0 <= i < self.n_in
        return 2 + i

    def nand(self, a, b):
        key = (min(a, b), max(a, b))
        if key in self._cache:
            return self._cache[key]
        n = self.n_in + 2 + len(self.gates)
        assert a < n and b < n, "NAND inputs must be earlier signals"
        self.gates.append((a, b))
        self._cache[key] = n
        return n

    # derived gates
    def NOT(self, a):
        return self.nand(a, a)

    def AND(self, *xs):
        acc = xs[0]
        for x in xs[1:]:
            acc = self.NOT(self.nand(acc, x))
        return acc

    def OR(self, *xs):
        acc = xs[0]
        for x in xs[1:]:
            acc = self.nand(self.NOT(acc), self.NOT(x))
        return acc

    def XOR(self, a, b):
        t = self.nand(a, b)
        return self.nand(self.nand(a, t), self.nand(b, t))

    def finish(self, outputs):
        """Append buffers so the outputs are the last len(outputs) signals, in order."""
        last = self.n_in + 2 + len(self.gates)
        tail = list(range(last - len(outputs), last))
        if outputs != tail:
            # Double-NOT buffers: all first inversions, then all second ones, so the last len(outputs)
            # signals are the outputs in order. Uncached: they must be fresh trailing signals.
            inv = []
            for o in outputs:
                inv.append(self.n_in + 2 + len(self.gates))
                self.gates.append((o, o))
            for i in inv:
                self.gates.append((i, i))
        self.n_out = len(outputs)
        return self

    # ---------------------------------------------------------------- simulate / encode

    def eval_bits(self, in_bits):
        sig = [0, 1] + list(in_bits)
        for a, b in self.gates:
            sig.append(0 if (sig[a] and sig[b]) else 1)
        return sig[-self.n_out:]

    def eval_bytes(self, data):
        bits = [(data[i >> 3] >> (i & 7)) & 1 if (i >> 3) < len(data) else 0 for i in range(self.n_in)]
        out = self.eval_bits(bits)
        res = bytearray((self.n_out + 7) // 8)
        for i, v in enumerate(out):
            res[i >> 3] |= v << (i & 7)
        return bytes(res)

    def encode(self):
        out = bytearray()
        for a, b in self.gates:
            out += b"\x00" + a.to_bytes(3, "big") + b.to_bytes(3, "big")
        return bytes(out)

    def depth(self):
        d = [0] * (self.n_in + 2)
        for a, b in self.gates:
            d.append(max(d[a], d[b]) + 1)
        return max(d[-self.n_out:])

    def summary(self):
        return {"nIn": self.n_in, "nOut": self.n_out, "gates": len(self.gates), "depth": self.depth(),
                "netlist": "0x" + self.encode().hex(),
                "gatesJson": [["NAND", a, b] for a, b in self.gates]}
