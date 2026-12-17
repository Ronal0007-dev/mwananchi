/* ============================================================
   Dodoma CC — Front-end JS
   1. Sidebar toggle (desktop rail collapse + mobile drawer + swipe)
   2. SweetAlert2 flash toasts
   3. SweetAlert2 confirm-before-submit forms
   ============================================================ */
(function () {
  'use strict';

  /* ============================================================
     PART 1 — SIDEBAR TOGGLE
     ============================================================ */
  var sidebar = document.getElementById('sidebar');
  var main    = document.getElementById('mainContent');
  var overlay = document.getElementById('sidebarOverlay');
  var toggle  = document.getElementById('sidebarToggle');
  var BP      = 860;

  /* -- topbar date -- */
  var dateEl = document.getElementById('topbarDate');
  if (dateEl) {
    dateEl.textContent = new Date().toLocaleDateString(undefined, {
      weekday: 'short', year: 'numeric', month: 'short', day: 'numeric'
    });
  }

  if (sidebar && toggle) {
    /* Restore desktop collapsed state on page load */
    if (window.innerWidth > BP && localStorage.getItem('sidebarCollapsed') === '1') {
      sidebar.classList.add('is-collapsed');
      if (main) main.classList.add('is-collapsed');
    }

    function isMobile() { return window.innerWidth <= BP; }

    function openDrawer() {
      sidebar.classList.add('is-open');
      if (overlay) { overlay.classList.add('is-visible'); }
      document.body.style.overflow = 'hidden';
      toggle.setAttribute('aria-expanded', 'true');
    }
    function closeDrawer() {
      sidebar.classList.remove('is-open');
      if (overlay) { overlay.classList.remove('is-visible'); }
      document.body.style.overflow = '';
      toggle.setAttribute('aria-expanded', 'false');
    }
    function collapseDesktop() {
      sidebar.classList.add('is-collapsed');
      if (main) main.classList.add('is-collapsed');
      localStorage.setItem('sidebarCollapsed', '1');
    }
    function expandDesktop() {
      sidebar.classList.remove('is-collapsed');
      if (main) main.classList.remove('is-collapsed');
      localStorage.setItem('sidebarCollapsed', '0');
    }

    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      if (isMobile()) {
        sidebar.classList.contains('is-open') ? closeDrawer() : openDrawer();
      } else {
        sidebar.classList.contains('is-collapsed') ? expandDesktop() : collapseDesktop();
      }
    });

    if (overlay) {
      overlay.addEventListener('click', closeDrawer);
      overlay.addEventListener('touchstart', closeDrawer, { passive: true });
    }

    sidebar.querySelectorAll('a.navlink').forEach(function (link) {
      link.addEventListener('click', function () { if (isMobile()) closeDrawer(); });
    });

    var resizeTimer;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (!isMobile()) {
          closeDrawer();
          if (localStorage.getItem('sidebarCollapsed') === '1') collapseDesktop();
          else expandDesktop();
        }
      }, 80);
    });

    /* Swipe right from left edge to open; swipe left to close */
    var touchStartX = null;
    document.addEventListener('touchstart', function (e) {
      touchStartX = e.touches[0].clientX;
    }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (touchStartX === null) return;
      var dx = e.changedTouches[0].clientX - touchStartX;
      touchStartX = null;
      if (!isMobile()) return;
      if (dx > 50 && e.changedTouches[0].clientX - dx < 30) openDrawer();
      if (dx < -60 && sidebar.classList.contains('is-open')) closeDrawer();
    }, { passive: true });
  }

  /* ============================================================
     PART 2 — SWEETALERT2 FLASH TOASTS
     Reads window.__flash injected by the layout/pug template.
     Shows each message as a non-blocking top-right toast.
     ============================================================ */
  function showToasts() {
    if (typeof Swal === 'undefined' || !window.__flash) return;

    var Toast = Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 4500,
      timerProgressBar: true,
      didOpen: function (toast) {
        toast.addEventListener('mouseenter', Swal.stopTimer);
        toast.addEventListener('mouseleave', Swal.resumeTimer);
      }
    });

    (window.__flash.success || []).forEach(function (msg) {
      Toast.fire({ icon: 'success', title: msg });
    });
    (window.__flash.error || []).forEach(function (msg) {
      Toast.fire({ icon: 'error', title: msg });
    });
  }

  /* ============================================================
     PART 3 — SWEETALERT2 CONFIRM-BEFORE-SUBMIT
     Any <form class="swal-confirm-form"> will show a SweetAlert
     confirmation dialog before submitting.
     Reads data attributes:
       data-title   — dialog title  (default: "Are you sure?")
       data-text    — dialog body   (default: "")
       data-confirm — confirm btn label (default: "Yes, proceed")
       data-icon    — icon type     (default: "warning")
     ============================================================ */
  function bindConfirmForms() {
    if (typeof Swal === 'undefined') return;

    document.querySelectorAll('form.swal-confirm-form').forEach(function (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var title   = form.getAttribute('data-title')   || 'Are you sure?';
        var text    = form.getAttribute('data-text')    || '';
        var confirm = form.getAttribute('data-confirm') || 'Yes, proceed';
        var icon    = form.getAttribute('data-icon')    || 'warning';

        Swal.fire({
          title:              title,
          text:               text,
          icon:               icon,
          showCancelButton:   true,
          confirmButtonText:  confirm,
          cancelButtonText:   'Cancel',
          reverseButtons:     true,
          focusCancel:        true
        }).then(function (result) {
          if (result.isConfirmed) {
            form.submit();
          }
        });
      });
    });
  }

  function bindStatusForms() {
    document.querySelectorAll('form.status-form').forEach(function (form) {
      form.addEventListener('submit', function (e) {
        var status = form.querySelector('[name="status"]').value;
        if (form.getAttribute('data-original-status') !== 'resolved' || status === 'resolved') return;

        e.preventDefault();
        var hasConsent = form.getAttribute('data-has-consent') === 'true';
        Swal.fire({
          title: 'Confirm Status Change',
          text: hasConsent
            ? 'Reopening this record will permanently remove its uploaded consent form.'
            : 'Provide a reason for reopening this record.',
          input: 'textarea',
          inputLabel: 'Reason for reopening',
          inputPlaceholder: 'Enter the reason for changing the status',
          inputAttributes: { maxlength: '2000', required: 'required' },
          inputValidator: function (value) {
            if (!value || !value.trim()) return 'A reason is required.';
          },
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'Confirm Status Change',
          cancelButtonText: 'Cancel',
          reverseButtons: true,
          focusCancel: true
        }).then(function (result) {
          if (result.isConfirmed) {
            form.querySelector('[name="confirmReopen"]').value = 'yes';
            form.querySelector('[name="statusReason"]').value = result.value.trim();
            form.submit();
          }
        });
      });
    });
  }

  /* Run both after SweetAlert has loaded.
     SweetAlert is loaded with `defer`, so we wait for DOMContentLoaded
     and then poll briefly if Swal isn't ready yet. */
  function waitForSwal(cb, attempts) {
    if (typeof Swal !== 'undefined') { cb(); return; }
    if ((attempts || 0) > 30) return;  // give up after ~1.5s
    setTimeout(function () { waitForSwal(cb, (attempts || 0) + 1); }, 50);
  }

  document.addEventListener('DOMContentLoaded', function () {
    waitForSwal(function () {
      showToasts();
      bindConfirmForms();
      bindStatusForms();
    });
  });

})();
