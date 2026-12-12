import type { StudyKit } from "./schema";

/** Source name that marks the built-in sample in the history. */
export const SAMPLE_SOURCE = "StudyForge sample";

/**
 * A ready-made kit so first-time visitors can try every tab without uploading
 * anything. Loaded entirely in the browser; never calls the API.
 */
export const SAMPLE_KIT: StudyKit = {
  title: "Photosynthesis (Sample Kit)",
  summary: {
    overview: `Photosynthesis is the process plants, algae and some bacteria use to turn light energy into chemical energy stored in glucose. The overall equation is 6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂, powered by light absorbed by chlorophyll inside chloroplasts.

The process runs in two linked stages. The light-dependent reactions in the thylakoid membranes split water, release O₂ and make ATP and NADPH. The Calvin cycle in the stroma then uses that ATP and NADPH to fix CO₂ into sugar.

The rate of photosynthesis is limited by whichever factor is in shortest supply: light intensity, CO₂ concentration or temperature. Understanding these limiting factors explains how farmers boost crop yields in greenhouses.`,
    sections: [
      {
        heading: "Where it happens",
        content:
          "Photosynthesis takes place in chloroplasts, found mainly in leaf mesophyll cells. Each chloroplast contains stacks of thylakoids (grana) surrounded by a fluid called the stroma. Chlorophyll a and b sit in the thylakoid membranes and absorb mostly red and blue light, reflecting green.",
      },
      {
        heading: "Light-dependent reactions",
        content:
          "In the thylakoid membranes, light excites electrons in chlorophyll (photosystems II and I). Water is split (photolysis): 2 H₂O → 4 H⁺ + 4 e⁻ + O₂, which replaces the lost electrons and releases oxygen as a by-product. The electron transport chain pumps H⁺ into the thylakoid space, and ATP synthase uses that gradient to make ATP. NADP⁺ is reduced to NADPH.",
      },
      {
        heading: "The Calvin cycle",
        content:
          "In the stroma, the enzyme RuBisCO fixes CO₂ onto ribulose bisphosphate (RuBP, 5 carbons), forming two molecules of 3-phosphoglycerate (3-PGA). ATP and NADPH reduce 3-PGA to G3P (glyceraldehyde-3-phosphate). Most G3P regenerates RuBP; the rest builds glucose. Three turns of the cycle fix 3 CO₂ and export one G3P.",
      },
      {
        heading: "Limiting factors",
        content:
          "Light intensity, CO₂ concentration and temperature each limit the rate. Raising the limiting factor increases the rate until another factor becomes limiting, so the graph levels off. Temperature acts through enzymes like RuBisCO: the rate rises to an optimum (often around 25–35 °C) and then falls as enzymes denature.",
      },
    ],
    keyPoints: [
      "Overall equation: 6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂ (light energy, chlorophyll).",
      "Light-dependent reactions occur in the thylakoid membranes and produce ATP, NADPH and O₂.",
      "The oxygen released comes from splitting water (photolysis), not from CO₂.",
      "The Calvin cycle in the stroma uses ATP and NADPH to fix CO₂ into G3P, the building block of glucose.",
      "RuBisCO is the enzyme that fixes CO₂ onto RuBP.",
      "The rate is set by the limiting factor: light, CO₂ or temperature.",
    ],
    keyTerms: [
      { term: "Chloroplast", definition: "The organelle where photosynthesis happens, containing thylakoids and stroma." },
      { term: "Chlorophyll", definition: "Green pigment in thylakoid membranes that absorbs red and blue light." },
      { term: "Thylakoid", definition: "Membrane sacs inside the chloroplast where the light-dependent reactions occur." },
      { term: "Stroma", definition: "Fluid surrounding the thylakoids; site of the Calvin cycle." },
      { term: "Photolysis", definition: "The light-driven splitting of water: 2 H₂O → 4 H⁺ + 4 e⁻ + O₂." },
      { term: "RuBisCO", definition: "Enzyme that fixes CO₂ onto RuBP in the first step of the Calvin cycle." },
      { term: "G3P", definition: "Glyceraldehyde-3-phosphate, the 3-carbon sugar made by the Calvin cycle and used to build glucose." },
      { term: "Limiting factor", definition: "The factor in shortest supply, which sets the rate of the process." },
    ],
  },
  flashcards: [
    { id: "f1", front: "What is the balanced overall equation for photosynthesis?", back: "6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂, using light energy absorbed by chlorophyll." },
    { id: "f2", front: "Where in the chloroplast do the light-dependent reactions take place?", back: "In the thylakoid membranes, where chlorophyll and the electron transport chain are found." },
    { id: "f3", front: "Where does the oxygen released by photosynthesis come from?", back: "From splitting water (photolysis) in the light-dependent reactions, not from CO₂." },
    { id: "f4", front: "Which two products of the light-dependent reactions does the Calvin cycle need?", back: "ATP (energy) and NADPH (reducing power), used to turn 3-PGA into G3P." },
    { id: "f5", front: "What does RuBisCO do?", back: "It fixes CO₂ onto RuBP, a 5-carbon sugar, forming two 3-PGA molecules: the first step of the Calvin cycle." },
    { id: "f6", front: "Why do leaves look green?", back: "Chlorophyll absorbs mostly red and blue light and reflects green light." },
    { id: "f7", front: "How many turns of the Calvin cycle export one G3P?", back: "Three turns, fixing 3 CO₂ molecules." },
    { id: "f8", front: "What is a limiting factor?", back: "The factor in shortest supply (light, CO₂ or temperature) that sets the rate of photosynthesis." },
    { id: "f9", front: "Why does the rate fall at high temperatures?", back: "Enzymes such as RuBisCO denature above their optimum, so reactions slow down." },
    { id: "f10", front: "How does ATP synthase make ATP in the chloroplast?", back: "H⁺ ions pumped into the thylakoid space flow back out through ATP synthase, which uses that flow to make ATP." },
  ],
  quiz: [
    { id: "q1", question: "Which gas is released as a by-product of photosynthesis?", options: ["Carbon dioxide", "Oxygen", "Nitrogen", "Water vapour"], correctIndex: 1, explanation: "Oxygen is released when water is split in the light-dependent reactions." },
    { id: "q2", question: "Where does the Calvin cycle take place?", options: ["Thylakoid membrane", "Mitochondrial matrix", "Stroma", "Cell wall"], correctIndex: 2, explanation: "The Calvin cycle runs in the stroma, the fluid around the thylakoids." },
    { id: "q3", question: "The O₂ released in photosynthesis originally comes from:", options: ["CO₂", "Glucose", "H₂O", "RuBP"], correctIndex: 2, explanation: "Photolysis splits water (2 H₂O → 4 H⁺ + 4 e⁻ + O₂), so the oxygen comes from water." },
    { id: "q4", question: "Which enzyme fixes CO₂ in the Calvin cycle?", options: ["ATP synthase", "RuBisCO", "Amylase", "Catalase"], correctIndex: 1, explanation: "RuBisCO attaches CO₂ to RuBP, the first step of carbon fixation." },
    { id: "q5", question: "Which products of the light-dependent reactions power the Calvin cycle?", options: ["ATP and NADPH", "Glucose and O₂", "CO₂ and H₂O", "ADP and NADP⁺"], correctIndex: 0, explanation: "ATP supplies energy and NADPH supplies electrons to reduce 3-PGA to G3P." },
    { id: "q6", question: "A plant in bright light with low CO₂ is photosynthesising slowly. What is the limiting factor?", options: ["Light intensity", "Temperature", "CO₂ concentration", "Chlorophyll"], correctIndex: 2, explanation: "Light is plentiful, so the factor in shortest supply, CO₂, limits the rate." },
    { id: "q7", question: "Why does chlorophyll appear green?", options: ["It absorbs green light", "It reflects green light", "It emits green light", "It stores green light"], correctIndex: 1, explanation: "Chlorophyll absorbs red and blue light and reflects green, which is what we see." },
    { id: "q8", question: "What is the first stable product when CO₂ is fixed onto RuBP?", options: ["Glucose", "G3P", "3-PGA", "NADPH"], correctIndex: 2, explanation: "RuBisCO's product splits into two 3-phosphoglycerate (3-PGA) molecules." },
    { id: "q9", question: "What happens to the rate of photosynthesis well above the optimum temperature?", options: ["It keeps rising", "It levels off", "It falls", "It is unaffected"], correctIndex: 2, explanation: "Enzymes like RuBisCO denature at high temperatures, so the rate falls." },
    { id: "q10", question: "What drives ATP synthase in the thylakoid membrane?", options: ["A flow of H⁺ ions", "Glucose breakdown", "CO₂ diffusion", "Heat from sunlight"], correctIndex: 0, explanation: "H⁺ pumped into the thylakoid space flows back through ATP synthase, powering ATP production." },
  ],
  learningPoints: [
    {
      id: "LP-1",
      number: 1,
      title: "The overall equation",
      objective: "Write and explain the balanced equation for photosynthesis, including where each product comes from.",
      keyExplanation: `Photosynthesis converts carbon dioxide and water into glucose and oxygen using light energy: 6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂.

A common mistake is thinking the released oxygen comes from CO₂. It actually comes from water, split during the light-dependent reactions. The carbon and most of the oxygen in glucose come from CO₂.`,
      example: "To make one glucose (C₆H₁₂O₆), a plant needs 6 CO₂ for the six carbons and releases 6 O₂ from the 6 H₂O it splits.",
      miniQuiz: [
        { question: "How many CO₂ molecules are needed to make one glucose?", options: ["1", "3", "6", "12"], correctIndex: 2, explanation: "Glucose has 6 carbons, each from one CO₂." },
        { question: "Which reactant is the source of the released O₂?", options: ["CO₂", "H₂O", "Glucose", "Chlorophyll"], correctIndex: 1, explanation: "Water is split in photolysis, releasing O₂." },
        { question: "What supplies the energy for photosynthesis?", options: ["Heat", "Glucose", "Light", "ATP from respiration"], correctIndex: 2, explanation: "Light energy absorbed by chlorophyll powers the process." },
      ],
    },
    {
      id: "LP-2",
      number: 2,
      title: "Light-dependent reactions vs the Calvin cycle",
      objective: "Compare the location, inputs and outputs of the two stages of photosynthesis.",
      keyExplanation: `The light-dependent reactions happen in the thylakoid membranes. They use light and water and produce ATP, NADPH and O₂.

The Calvin cycle happens in the stroma. It uses CO₂, ATP and NADPH to make G3P, which builds glucose. The two stages are linked: the Calvin cycle needs the ATP and NADPH the light reactions make.`,
      example: "If a plant is moved into darkness, the light reactions stop, ATP and NADPH run out, and the Calvin cycle stops soon after.",
      miniQuiz: [
        { question: "Which stage releases oxygen?", options: ["Calvin cycle", "Light-dependent reactions", "Both", "Neither"], correctIndex: 1, explanation: "O₂ comes from photolysis in the light-dependent reactions." },
        { question: "Where does the Calvin cycle occur?", options: ["Thylakoid membrane", "Stroma", "Nucleus", "Cytoplasm"], correctIndex: 1, explanation: "The Calvin cycle runs in the stroma." },
        { question: "Why does the Calvin cycle stop soon after the lights go out?", options: ["CO₂ runs out", "ATP and NADPH run out", "Chlorophyll breaks down", "Glucose builds up"], correctIndex: 1, explanation: "It depends on ATP and NADPH from the light-dependent reactions." },
      ],
    },
    {
      id: "LP-3",
      number: 3,
      title: "Limiting factors",
      objective: "Identify the limiting factor in a given situation and explain its effect on the rate of photosynthesis.",
      keyExplanation: `The rate of photosynthesis is set by whichever factor is in shortest supply: light intensity, CO₂ concentration or temperature.

Increasing the limiting factor raises the rate until another factor becomes limiting and the graph levels off. Temperature is different: above the optimum, enzymes denature and the rate falls.`,
      example: "A greenhouse grower adds CO₂ and lighting so that neither limits the rate, raising crop yield as long as the temperature stays near the optimum.",
      miniQuiz: [
        { question: "On a rate vs light graph, why does the curve level off?", options: ["The plant dies", "Another factor becomes limiting", "Light stops being absorbed", "Glucose runs out"], correctIndex: 1, explanation: "Once light is plentiful, CO₂ or temperature limits the rate." },
        { question: "Which factor causes the rate to fall when increased too much?", options: ["Light", "CO₂", "Temperature", "Water"], correctIndex: 2, explanation: "High temperatures denature enzymes such as RuBisCO." },
        { question: "A plant on a cold, bright day with plenty of CO₂ is limited by:", options: ["Light", "CO₂", "Temperature", "Chlorophyll"], correctIndex: 2, explanation: "Light and CO₂ are plentiful, so low temperature limits enzyme activity." },
      ],
    },
  ],
};
