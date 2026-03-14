import * as ort from 'onnxruntime-web';

let session: ort.InferenceSession | null = null;
let isInitializing = false; 

let sharedCanvas: HTMLCanvasElement | null = null;
let sharedCtx: CanvasRenderingContext2D | null = null;

// --- THE OVERRIDE: Force the browser to use high-speed WASM ---
ort.env.wasm.numThreads = 4;   // Use 4 cores
ort.env.wasm.simd = true;      // Force high-speed math
// --------------------------------------------------------------

export async function initModel() {
  if (session || isInitializing) return;
  
  isInitializing = true; 
  
  try {
    console.log("Initializing YOLOv8 session...");
    session = await ort.InferenceSession.create('/model.onnx', {
      executionProviders: ['wasm'], // Stick to pure WASM for max stability across devices
      graphOptimizationLevel: 'all'
    });
    console.log("AI Model loaded successfully!");
  } catch (e) {
    console.error("Failed to load model:", e);
  } finally {
    isInitializing = false; 
  }
}

export async function runMachineInference(imagePaths: string[]): Promise<{ counts: number[], timeInSeconds: number }> {
  if (!session) await initModel();
  if (!session) return { counts: [0,0,0,0,0,0], timeInSeconds: 0 };

  const counts: number[] = [];
  let totalInferenceTime = 0; 

  for (const path of imagePaths) {
    const img = new Image();
    img.src = path;
    await new Promise((resolve) => { img.onload = resolve; });

    const tensor = preprocess(img);
    
    const stepStart = performance.now();
    
    const feeds: Record<string, ort.Tensor> = {};
    feeds[session.inputNames[0]] = tensor;
    const outputData = await session.run(feeds);
    const outputTensor = outputData[session.outputNames[0]];

    const humanCount = processOutput(outputTensor);
    
    const stepEnd = performance.now();
    totalInferenceTime += (stepEnd - stepStart);

    counts.push(humanCount);

    // 2. MEMORY LEAK FIX: Manually destroy the tensors to prevent RAM bloating
    if (typeof (tensor as any).dispose === 'function') (tensor as any).dispose();
    if (typeof (outputTensor as any).dispose === 'function') (outputTensor as any).dispose();
  }

  const timeInSeconds = Number((totalInferenceTime / 1000).toFixed(2));

  return { counts, timeInSeconds };
}

function preprocess(image: HTMLImageElement): ort.Tensor {
  // Use the shared canvas instead of creating a new one every single time
  if (!sharedCanvas || !sharedCtx) {
    sharedCanvas = document.createElement('canvas');
    sharedCanvas.width = 640;
    sharedCanvas.height = 640;
    // willReadFrequently optimizes the canvas for heavy data extraction
    sharedCtx = sharedCanvas.getContext('2d', { willReadFrequently: true })!; 
  }
  
  sharedCtx.drawImage(image, 0, 0, 640, 640);
  const imageData = sharedCtx.getImageData(0, 0, 640, 640).data;
  const float32Data = new Float32Array(3 * 640 * 640);
  
  for (let i = 0; i < 640 * 640; i++) {
    float32Data[i] = imageData[i * 4] / 255.0;                   
    float32Data[i + 640 * 640] = imageData[i * 4 + 1] / 255.0;     
    float32Data[i + 2 * 640 * 640] = imageData[i * 4 + 2] / 255.0; 
  }
  
  return new ort.Tensor('float32', float32Data, [1, 3, 640, 640]);
}

function processOutput(tensor: ort.Tensor): number {
  const data = tensor.data as Float32Array;
  const numBoxes = 8400; 
  
  const classOffset = 4; 
  const confidenceThreshold = 0.5;
  const boxes = [];

  for (let i = 0; i < numBoxes; i++) {
    const score = data[classOffset * numBoxes + i]; 
    if (score > confidenceThreshold) {
      const xc = data[0 * numBoxes + i];
      const yc = data[1 * numBoxes + i];
      const w = data[2 * numBoxes + i];
      const h = data[3 * numBoxes + i];
      
      boxes.push({
        x1: xc - w / 2, y1: yc - h / 2, x2: xc + w / 2, y2: yc + h / 2, score
      });
    }
  }

  boxes.sort((a, b) => b.score - a.score);
  const selectedBoxes = [];
  
  for (const box of boxes) {
    let keep = true;
    for (const selected of selectedBoxes) {
      const iou = calculateIoU(box, selected);
      if (iou > 0.45) { 
        keep = false;
        break;
      }
    }
    if (keep) selectedBoxes.push(box);
  }

  return selectedBoxes.length;
}

function calculateIoU(box1: any, box2: any) {
  const xLeft = Math.max(box1.x1, box2.x1);
  const yTop = Math.max(box1.y1, box2.y1);
  const xRight = Math.min(box1.x2, box2.x2);
  const yBottom = Math.min(box1.y2, box2.y2);

  if (xRight < xLeft || yBottom < yTop) return 0.0;

  const intersectionArea = (xRight - xLeft) * (yBottom - yTop);
  const box1Area = (box1.x2 - box1.x1) * (box1.y2 - box1.y1);
  const box2Area = (box2.x2 - box2.x1) * (box2.y2 - box2.y1);

  return intersectionArea / (box1Area + box2Area - intersectionArea);
}