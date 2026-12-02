import type { MessageKey } from "./de";

/** English dictionary. Must contain every key of `de`. */
export const en: Record<MessageKey, string> = {
  "app.title": "Heat2D",
  "app.docName": "Untitled",
  "app.docState": "Placeholder scene",

  "menu.file": "File",
  "menu.edit": "Edit",
  "menu.view": "View",
  "menu.help": "Help",
  "menu.undo": "Undo",
  "menu.redo": "Redo",
  "menu.settings": "Settings",

  "time.reset": "Reset to t = 0",
  "time.step": "Single step",
  "time.play": "Play",
  "time.pause": "Pause",
  "time.running": "running",
  "time.paused": "paused",
  "time.steps": "steps",
  "time.steady": "Solve steady state",

  "mode.label": "Accuracy mode",
  "mode.interactive": "Interactive",
  "mode.accurate": "Accurate",
  "accuracy.label": "Accuracy",
  "accuracy.none": "Accuracy –",

  "theme.toggle.toDark": "Dark theme",
  "theme.toggle.toLight": "Light theme",
  "lang.toggle": "Switch language",

  "toolbar.label": "Tools",
  "toolbar.select.tooltip": "Select (V)",
  "toolbar.rect.tooltip": "Rectangle (R)",
  "toolbar.ellipse.tooltip": "Ellipse (E)",
  "toolbar.polygon.tooltip": "Polygon (P)",
  "toolbar.sensor.tooltip": "Sensor (S)",
  "toolbar.hand.tooltip": "Hand (H)",
  "toolbar.zoom.tooltip": "Zoom (Z)",

  "view.colorScale": "Colour scale",
  "view.inferno": "Inferno",
  "view.isotherms": "Isotherms",
  "view.heatFlow": "Heat flow",
  "view.streamlines": "Streamlines",
  "view.fieldLabel": "Simulation field",
  "legend.temperature": "Temperature",

  "inspector.object": "Object",
  "inspector.scene": "Scene",
  "inspector.field": "Field",
  "inspector.resolution": "Resolution",
  "inspector.substeps": "Steps per frame (max)",
  "inspector.sceneInfo":
    "Test scene: copper bar in PVC, heater at 70 °C, heat transfer h = 10 W/(m²·K) to 20 °C. Conduction with RKL2 super-steps.",
  "inspector.objectEmpty": "No part selected",
  "inspector.objectEmptyHint": "Drawing tools follow in a later version.",

  "bottom.sensors": "Sensors",
  "bottom.sensorsEmpty": "No sensors yet",
  "bottom.graph": "History",
  "bottom.graphEmpty": "The graph appears once a sensor is placed.",
  "bottom.balance": "Energy balance",
  "bottom.balanceEmpty": "No balance available yet",

  "status.gpu": "GPU (WebGPU)",
  "status.gpuSoftware": "GPU (software)",
  "status.noGpu": "No WebGPU",
  "status.gpuPending": "Starting GPU …",
  "status.grid": "Grid {n}",
  "status.dt": "Δt {v}",
  "status.stepsPerSecond": "{v} steps/s",
  "status.schemeExplicit": "explicit",
  "status.schemeRkl2": "RKL2 · {s} stages",
  "status.precision": "Precision f32",

  "gpu.unsupported.title": "WebGPU is not available",
  "gpu.unsupported.body":
    "This browser does not support WebGPU or it is disabled. Please use a current version of Chrome, Edge or Firefox. A CPU mode follows in a later version.",
  "gpu.noAdapter.title": "No suitable graphics adapter found",
  "gpu.noAdapter.body":
    "WebGPU is present but no graphics adapter was provided. Update the graphics driver or enable hardware acceleration in the browser.",
  "gpu.error.title": "The GPU could not be started",
  "gpu.error.body": "Error while setting up WebGPU: {message}",
  "gpu.lost.title": "Connection to the GPU lost",
  "gpu.lost.body": "Recreating GPU resources …",
};
