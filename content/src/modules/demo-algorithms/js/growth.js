  /* ============================================================
     GROWTH ENGINE
     The usual suspects as plain functions of n, a crossover finder for
     "c1·f(n) versus c2·g(n)", and binary search with every probe logged.
     ============================================================ */
  var GROWTH = (function () {
    function lg(n) { return Math.log(n) / Math.LN2; }
    /* ln(n!) — exact sum for small n, Stirling's series beyond (error < 1e-9 there). */
    function lnFact(n) {
      if (n <= 30) { var s = 0; for (var k = 2; k <= n; k++) s += Math.log(k); return s; }
      return n * Math.log(n) - n + 0.5 * Math.log(2 * Math.PI * n) + 1 / (12 * n) - 1 / (360 * n * n * n);
    }

    var FNS = [
      { key: 'c1',    tex: '1',          f: function () { return 1; } },
      { key: 'logn',  tex: 'log n',      f: function (n) { return lg(Math.max(1, n)); } },
      { key: 'sqrtn', tex: '√n',         f: function (n) { return Math.sqrt(n); } },
      { key: 'n',     tex: 'n',          f: function (n) { return n; } },
      { key: 'nlogn', tex: 'n log n',    f: function (n) { return n * lg(Math.max(1, n)); } },
      { key: 'n2',    tex: 'n²',         f: function (n) { return n * n; } },
      { key: 'n3',    tex: 'n³',         f: function (n) { return n * n * n; } },
      { key: 'exp2',  tex: '2ⁿ',         f: function (n) { return Math.pow(2, n); } },
      { key: 'fact',  tex: 'n!',         f: function (n) { return Math.exp(lnFact(Math.round(n))); } }
    ];
    var BY = {};
    FNS.forEach(function (x) { BY[x.key] = x; });

    /* Smallest integer n ≥ 2 from which c1·f(n) ≥ c2·g(n) holds for every
       n up to the search limit, i.e. where f has overtaken g for good. Null
       if that never happens below the limit. */
    function crossover(fKey, c1, gKey, c2, limit) {
      var f = BY[fKey].f, g = BY[gKey].f, last = null;
      limit = limit || 20000;
      for (var n = limit; n >= 2; n--) {
        if (c1 * f(n) >= c2 * g(n)) last = n; else break;
      }
      return last;
    }

    /* Binary search over a sorted array. Every probe is recorded. */
    function bsearch(a, x) {
      var lo = 0, hi = a.length - 1, probes = [];
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        var rel = a[mid] === x ? 'eq' : (a[mid] < x ? 'lt' : 'gt');
        probes.push({ lo: lo, hi: hi, mid: mid, v: a[mid], rel: rel });
        if (rel === 'eq') return { found: true, index: mid, probes: probes };
        if (rel === 'lt') lo = mid + 1; else hi = mid - 1;
      }
      probes.push({ lo: lo, hi: hi, mid: null, v: null, rel: 'empty' });
      return { found: false, index: -1, probes: probes };
    }

    /* Worst-case number of three-way probes for an array of length n. */
    function worstProbes(n) { return n < 1 ? 0 : Math.floor(lg(n)) + 1; }

    return { FNS: FNS, BY: BY, lg: lg, crossover: crossover, bsearch: bsearch, worstProbes: worstProbes };
  })();
