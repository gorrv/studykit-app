  /* ============================================================
     SHARED HELPERS
     esc() is used everywhere a tool interpolates user input into HTML.
     ============================================================ */
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
