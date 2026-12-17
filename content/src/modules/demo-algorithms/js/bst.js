  /* ============================================================
     BINARY SEARCH TREE ENGINE
     Plain unbalanced BST: insert, search, traversals, and a layout that
     puts each node at its in-order rank horizontally and its depth
     vertically — which is why the drawing never crosses an edge.
     Duplicates are ignored (a set, not a multiset).
     ============================================================ */
  var BST = (function () {
    function node(k) { return { k: k, l: null, r: null }; }

    /* Insert k; return the keys compared on the way down. */
    function insert(root, k) {
      var path = [];
      if (!root) return { root: node(k), path: path, added: true };
      var cur = root;
      while (true) {
        path.push(cur.k);
        if (k === cur.k) return { root: root, path: path, added: false };
        var side = k < cur.k ? 'l' : 'r';
        if (!cur[side]) { cur[side] = node(k); return { root: root, path: path, added: true }; }
        cur = cur[side];
      }
    }

    function search(root, k) {
      var path = [], cur = root;
      while (cur) {
        path.push(cur.k);
        if (k === cur.k) return { found: true, path: path };
        cur = k < cur.k ? cur.l : cur.r;
      }
      return { found: false, path: path };
    }

    function build(keys) {
      var root = null;
      keys.forEach(function (k) { root = insert(root, k).root; });
      return root;
    }

    function height(t) { return t ? 1 + Math.max(height(t.l), height(t.r)) : -1; }
    function size(t) { return t ? 1 + size(t.l) + size(t.r) : 0; }
    function inorder(t, out) { out = out || []; if (t) { inorder(t.l, out); out.push(t.k); inorder(t.r, out); } return out; }
    function preorder(t, out) { out = out || []; if (t) { out.push(t.k); preorder(t.l, out); preorder(t.r, out); } return out; }
    function postorder(t, out) { out = out || []; if (t) { postorder(t.l, out); postorder(t.r, out); out.push(t.k); } return out; }
    function depthSum(t, d) { d = d || 0; return t ? d + depthSum(t.l, d + 1) + depthSum(t.r, d + 1) : 0; }

    /* Nodes with x = in-order rank, y = depth, plus parent links. */
    function layout(t) {
      var nodes = [], rank = 0;
      (function walk(n, d, parent) {
        if (!n) return;
        walk(n.l, d + 1, n.k);
        nodes.push({ k: n.k, x: rank++, y: d, parent: parent });
        walk(n.r, d + 1, n.k);
      })(t, 0, null);
      return nodes;
    }

    /* The insertion order that builds a perfectly balanced tree from a
       sorted list: middle first, then each half the same way. */
    function balancedOrder(sorted) {
      var out = [];
      (function go(lo, hi) {
        if (lo > hi) return;
        var mid = (lo + hi) >> 1;
        out.push(sorted[mid]); go(lo, mid - 1); go(mid + 1, hi);
      })(0, sorted.length - 1);
      return out;
    }

    function minHeight(n) { return n < 1 ? -1 : Math.ceil(Math.log(n + 1) / Math.LN2) - 1; }

    return { insert: insert, search: search, build: build, height: height, size: size,
             inorder: inorder, preorder: preorder, postorder: postorder, depthSum: depthSum,
             layout: layout, balancedOrder: balancedOrder, minHeight: minHeight };
  })();
