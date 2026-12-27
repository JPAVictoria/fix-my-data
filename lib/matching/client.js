/** Run a scan or check off the main thread, so the page stays responsive. */
export function runTask(task, input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      resolve(data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("The check stopped unexpectedly. Try again."));
    };
    worker.postMessage({ task, input });
  });
}
