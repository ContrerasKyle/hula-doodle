# Hula Doodle

Hula Doodle is a simple drawing game that uses a neural network to recognize doodles directly in your web browser.

## How It Works

1. Draw something on the drawing pad.
2. The app processes your drawing into a 28×28 image.
3. A convolutional neural network analyzes the drawing.
4. The model predicts which of the 20 categories best matches your drawing.

The model was trained using Google Colab.

## Test Accuracy

**93.38%**

This is the model's test accuracy on the test dataset. Actual predictions may vary depending on how a drawing is made.

## Project Files

```text
Hula-Doodle/
├── index.html
├── style.css
├── app.js
└── model/
    ├── model.json
    ├── group1-shard1of1.bin
    └── labels.json
```

- `index.html` – Main web page.
- `style.css` – Page design and layout.
- `app.js` – Drawing and prediction logic.
- `model/model.json` – Neural network model structure.
- `model/group1-shard1of1.bin` – Model weights.
- `model/labels.json` – The 20 category names.

## How to Run

1. Download or clone this repository.
2. Open a terminal in the project folder.
3. Run:

   ```bash
   python -m http.server 8000
   ```

4. Open your browser and visit:

   `http://localhost:8000`

Make sure the `model` folder stays in the same location as the project files.

## Known Limits

- The model recognizes only the 20 categories it was trained on.
- Predictions are not always correct.
- Drawing style and clarity can affect the results.
- The app requires an internet connection to load TensorFlow.js from its CDN.

## App Link

Coming Soon

## Credits

**Dataset:** The Quick, Draw! Dataset by Google, Inc., licensed under the Creative Commons Attribution 4.0 International License (CC BY 4.0).

https://github.com/googlecreativelab/quickdraw-dataset

**AI Assistance:** ChatGPT was used to help with development and documentation.