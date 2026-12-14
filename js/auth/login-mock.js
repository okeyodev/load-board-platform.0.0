import { demoFill } from "./shared.js";

export function initializeMockLogin() {
  const tools = document.querySelector("[data-mock-tools]");
  if (!tools) return;
  tools.hidden = false;
  tools.innerHTML = `<div class="auth-links">
    <p class="small muted">Development: select a demo account to fill the form, then sign in.</p>
    <div class="row" style="margin-top:8px">
      <button type="button" class="btn btn--secondary btn--sm" data-demo-fill="adaeze@example.ng">Customer demo</button>
      <button type="button" class="btn btn--secondary btn--sm" data-demo-fill="ops@loadboard.ng">Operations demo</button>
      <button type="button" class="btn btn--secondary btn--sm" data-demo-fill="mgmt@loadboard.ng">Management demo</button>
      <button type="button" class="btn btn--secondary btn--sm" data-demo-fill="musa@loadboard.ng">Driver demo</button>
      <button type="button" class="btn btn--secondary btn--sm" data-demo-fill="amina@loadboard.ng">Available driver demo</button>
    </div>
  </div>
  <details class="auth-demo" data-mock-note>
    <summary>Development mode — simulated accounts, not production</summary>
    <p style="margin-top:8px">Demo password: <code>Demo1234!</code>. Verification code: <code>123456</code>. Reset token: <code>DEMO-RESET-1234</code>.</p>
  </details>`;
  tools.querySelectorAll("[data-demo-fill]").forEach((button) => {
    button.addEventListener("click", () =>
      demoFill(button.dataset.demoFill, "Demo1234!"),
    );
  });
}
