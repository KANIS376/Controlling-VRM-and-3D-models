import { useState } from 'react';

const TrackingInstructions = ({ isVisible, onClose }) => {
  const [currentStep, setCurrentStep] = useState(0);

  const instructions = [
    {
      title: "Camera Setup",
      content: "Position yourself 3-6 feet away from your camera. Ensure good lighting and a clear background.",
      icon: "📹"
    },
    {
      title: "Body Position",
      content: "Stand or sit with your upper body visible in the camera frame. Keep your arms and hands in view.",
      icon: "🧍"
    },
    {
      title: "Movement Tips",
      content: "Make slow, deliberate movements. The system tracks your shoulders, arms, hands, and head movements.",
      icon: "🤸"
    },
    {
      title: "Tracked Joints",
      content: "Upper body only: Head, neck, chest, shoulders, upper arms, lower arms, and finger movements.",
      icon: "🦴"
    }
  ];

  if (!isVisible) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold">Camera Tracking Guide</h3>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 text-xl"
          >
            ×
          </button>
        </div>

        <div className="mb-6">
          <div className="flex justify-center mb-4">
            <div className="text-4xl">{instructions[currentStep].icon}</div>
          </div>
          <h4 className="text-md font-medium mb-2 text-center">
            {instructions[currentStep].title}
          </h4>
          <p className="text-sm text-gray-600 text-center">
            {instructions[currentStep].content}
          </p>
        </div>

        <div className="flex justify-between items-center">
          <button
            onClick={() => setCurrentStep(Math.max(0, currentStep - 1))}
            disabled={currentStep === 0}
            className="px-3 py-1 text-sm bg-gray-100 hover:bg-gray-200 rounded disabled:opacity-50"
          >
            Previous
          </button>
          
          <div className="flex space-x-1">
            {instructions.map((_, index) => (
              <div
                key={index}
                className={`w-2 h-2 rounded-full ${
                  index === currentStep ? 'bg-blue-500' : 'bg-gray-300'
                }`}
              />
            ))}
          </div>

          {currentStep < instructions.length - 1 ? (
            <button
              onClick={() => setCurrentStep(currentStep + 1)}
              className="px-3 py-1 text-sm bg-blue-500 hover:bg-blue-600 text-white rounded"
            >
              Next
            </button>
          ) : (
            <button
              onClick={onClose}
              className="px-3 py-1 text-sm bg-green-500 hover:bg-green-600 text-white rounded"
            >
              Got it!
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default TrackingInstructions;
