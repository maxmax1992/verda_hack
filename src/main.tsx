import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

// Canvas textures capture the font at draw time.
Promise.allSettled([
  document.fonts.load("800 32px Baloo"),
  document.fonts.load("700 24px Quicksand"),
]).then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
