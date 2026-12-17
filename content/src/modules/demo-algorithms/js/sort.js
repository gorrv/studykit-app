  /* ============================================================
     SORTING ENGINE
     Four comparison sorts, each instrumented to record every comparison
     and every write. With record=true they also return a frame per
     event for the step-through visualiser; with record=false they only
     count, which is what the comparison-count experiment needs at n=512.

     A frame: { a, cmp:[i,j]|null, swp:[i,j]|null, wr:k|null, piv:p|null,
                range:[lo,hi)|null, done:[bool], note, c, w }
     ============================================================ */
  var SORT = (function () {
    function run(name, input, record) {
      var a = input.slice(), n = a.length;
      var st = { c: 0, w: 0, frames: [], done: new Array(n).fill(false) };
      function snap(ev) {
        if (!record) return;
        st.frames.push({
          a: a.slice(), cmp: ev.cmp || null, swp: ev.swp || null,
          wr: ev.wr === undefined ? null : ev.wr, piv: ev.piv === undefined ? null : ev.piv,
          range: ev.range || null, done: st.done.slice(), note: ev.note || '', c: st.c, w: st.w
        });
      }
      function swap(i, j, ev) {
        var t = a[i]; a[i] = a[j]; a[j] = t; st.w += 2; snap(ev);
      }

      snap({ note: 'Start: ' + n + ' items, nothing compared yet.' });

      if (name === 'insertion') {
        if (n) st.done[0] = true;
        for (var i = 1; i < n; i++) {
          var j = i;
          while (j > 0) {
            var bigger = a[j - 1] > a[j];
            st.c++;
            snap({ cmp: [j - 1, j], note: 'Compare ' + a[j - 1] + ' and ' + a[j] +
              (bigger ? ' — out of order, so swap.' : ' — in order, so ' + a[j] + ' has found its place.') });
            if (!bigger) break;
            swap(j - 1, j, { swp: [j - 1, j], note: 'Swap: ' + a[j - 1] + ' moves left past ' + a[j] + '.' });
            j--;
          }
          for (var k = 0; k <= i; k++) st.done[k] = true;
          snap({ note: 'The first ' + (i + 1) + ' items are now sorted among themselves.' });
        }
      } else if (name === 'selection') {
        for (var s = 0; s < n - 1; s++) {
          var m = s;
          for (var t = s + 1; t < n; t++) {
            st.c++;
            snap({ cmp: [m, t], piv: m, note: 'Smallest so far is ' + a[m] + '; compare with ' + a[t] + '.' });
            if (a[t] < a[m]) m = t;
          }
          if (m !== s) swap(s, m, { swp: [s, m], note: 'Swap the minimum ' + a[s] + ' into position ' + s + '.' });
          st.done[s] = true;
          snap({ note: 'Position ' + s + ' is final.' });
        }
        if (n) st.done[n - 1] = true;
      } else if (name === 'merge') {
        var aux = new Array(n);
        (function sort(lo, hi) {
          if (hi - lo < 2) return;
          var mid = (lo + hi) >> 1;
          sort(lo, mid); sort(mid, hi);
          for (var q = lo; q < hi; q++) aux[q] = a[q];
          var i = lo, j = mid, k = lo;
          while (i < mid && j < hi) {
            st.c++;
            var takeLeft = aux[i] <= aux[j];
            snap({ range: [lo, hi], wr: k, note: 'Merge [' + lo + ',' + hi + '): compare ' + aux[i] + ' (left) with ' +
              aux[j] + ' (right); take ' + (takeLeft ? aux[i] : aux[j]) + '.' });
            a[k] = takeLeft ? aux[i++] : aux[j++]; st.w++;
            k++;
          }
          while (i < mid) { a[k++] = aux[i++]; st.w++; }
          while (j < hi) { a[k++] = aux[j++]; st.w++; }
          if (lo === 0 && hi === n) for (var z = 0; z < n; z++) st.done[z] = true;
          snap({ range: [lo, hi], note: 'Merged [' + lo + ',' + hi + ') — copy the leftovers without comparing.' });
        })(0, n);
      } else if (name === 'quick') {
        (function sort(lo, hi) {           // inclusive bounds, Lomuto partition, last item is the pivot
          if (lo > hi) return;
          if (lo === hi) { st.done[lo] = true; return; }
          var p = a[hi], i = lo;
          snap({ piv: hi, range: [lo, hi + 1], note: 'Partition [' + lo + ',' + (hi + 1) + ') around pivot ' + p + '.' });
          for (var j = lo; j < hi; j++) {
            st.c++;
            var small = a[j] < p;
            snap({ cmp: [j, hi], piv: hi, range: [lo, hi + 1], note: 'Is ' + a[j] + ' < ' + p + '? ' + (small ? 'yes — it belongs on the left.' : 'no — leave it.') });
            if (small) {
              if (i !== j) swap(i, j, { swp: [i, j], piv: hi, range: [lo, hi + 1], note: 'Swap ' + a[j] + ' into the "smaller" block.' });
              i++;
            }
          }
          if (i !== hi) swap(i, hi, { swp: [i, hi], piv: i, range: [lo, hi + 1], note: 'Put the pivot ' + p + ' between the two blocks.' });
          st.done[i] = true;
          snap({ piv: i, range: [lo, hi + 1], note: 'Pivot ' + p + ' is in its final place, index ' + i + '.' });
          sort(lo, i - 1); sort(i + 1, hi);
        })(0, n - 1);
      } else {
        throw new Error('unknown algorithm: ' + name);
      }
      for (var d = 0; d < n; d++) st.done[d] = true;
      snap({ note: 'Sorted, using ' + st.c + ' comparisons.' });
      return { result: a, comparisons: st.c, writes: st.w, frames: st.frames };
    }

    /* Inputs for the experiments. All deterministic given the seed. */
    function make(kind, n, seed) {
      var rnd = kitRng(seed || 7), a = [], i;
      for (i = 0; i < n; i++) a.push(i + 1);
      if (kind === 'sorted') return a;
      if (kind === 'reversed') return a.reverse();
      if (kind === 'few') { for (i = 0; i < n; i++) a[i] = 1 + Math.floor(rnd() * 4) * Math.max(1, Math.floor(n / 4)); return a; }
      for (i = n - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
      if (kind === 'nearly') {
        a.sort(function (x, y) { return x - y; });
        for (i = 0; i < Math.max(1, Math.floor(n / 10)); i++) {
          var p = Math.floor(rnd() * (n - 1)); var u = a[p]; a[p] = a[p + 1]; a[p + 1] = u;
        }
      }
      return a;
    }

    /* Inversions: pairs i<j with a[i]>a[j]. Insertion sort does exactly
       this many swaps, which is the bridge between the two in the notes. */
    function inversions(a) {
      var c = 0;
      for (var i = 0; i < a.length; i++) for (var j = i + 1; j < a.length; j++) if (a[i] > a[j]) c++;
      return c;
    }

    return { run: run, make: make, inversions: inversions, names: ['insertion', 'selection', 'merge', 'quick'] };
  })();
