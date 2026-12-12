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
    tldr: "Photosynthesis is how plants turn sunlight, water and carbon dioxide into sugar and oxygen. It feeds almost every food chain on Earth and puts the oxygen we breathe into the air.",
    detailLevel: "standard",
    sections: [
      {
        heading: "Where it happens",
        bullets: [
          "Photosynthesis takes place in **chloroplasts**, mostly in leaf **mesophyll** cells.",
          "Each chloroplast holds stacks of **thylakoids** (grana) surrounded by fluid called the **stroma**.",
          "**Chlorophyll a and b** in the thylakoid membranes absorb mostly **red and blue light** and reflect green.",
        ],
        processFlow: "",
      },
      {
        heading: "Light-dependent reactions",
        bullets: [
          "Happen in the **thylakoid membranes**; light excites electrons in **photosystems II and I**.",
          "**Photolysis** splits water: **2 H₂O → 4 H⁺ + 4 e⁻ + O₂**, releasing oxygen as a by-product.",
          "H⁺ pumped into the thylakoid space flows back through **ATP synthase**, making **ATP**.",
          "**NADP⁺** is reduced to **NADPH**, which carries electrons to the Calvin cycle.",
        ],
        processFlow: "Light absorbed by chlorophyll → water split (O₂ released) → H⁺ gradient drives ATP synthase → ATP and NADPH made",
      },
      {
        heading: "The Calvin cycle",
        bullets: [
          "Runs in the **stroma** and uses the ATP and NADPH from the light reactions.",
          "**RuBisCO** fixes CO₂ onto **RuBP** (5 carbons), giving two **3-PGA** molecules.",
          "ATP and NADPH reduce 3-PGA to **G3P**; most G3P regenerates RuBP, the rest builds glucose.",
          "**Three turns** fix 3 CO₂ and export **one G3P**.",
        ],
        processFlow: "CO₂ fixed onto RuBP by RuBisCO → 3-PGA reduced to G3P → RuBP regenerated → G3P builds glucose",
      },
      {
        heading: "Limiting factors",
        bullets: [
          "The rate is set by the factor in shortest supply: **light intensity**, **CO₂ concentration** or **temperature**.",
          "Raising the limiting factor raises the rate until another factor limits it, so the graph **levels off**.",
          "Temperature acts through enzymes: the rate rises to an **optimum (about 25–35 °C)**, then falls as enzymes **denature**.",
        ],
        processFlow: "",
      },
    ],
    confusedTerms: [
      {
        termA: "Thylakoid",
        termB: "Stroma",
        difference: "Thylakoids are the membrane sacs where the light-dependent reactions happen; the stroma is the fluid around them where the Calvin cycle runs.",
      },
      {
        termA: "RuBP",
        termB: "RuBisCO",
        difference: "RuBP is the 5-carbon sugar that accepts CO₂; RuBisCO is the enzyme that attaches the CO₂ to it.",
      },
      {
        termA: "Light-dependent reactions",
        termB: "Calvin cycle",
        difference: "The light reactions capture energy (making ATP, NADPH and O₂); the Calvin cycle spends that energy to build sugar from CO₂.",
      },
    ],
    memoryTricks: [
      "**\"Light makes the batteries, Calvin spends them\"**: the light reactions charge ATP and NADPH, and the Calvin cycle uses them to build sugar.",
      "**O₂ comes from H₂O**: both have an \"O\" you can see. The oxygen you breathe was once part of a water molecule, not CO₂.",
      "**Limiting factor = the slowest worker on an assembly line**: speeding up anyone else won't help until that worker speeds up.",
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
    { id: "q1", topic: "Light-dependent reactions", question: "Which gas is released as a by-product of photosynthesis?", options: ["Carbon dioxide", "Oxygen", "Nitrogen", "Water vapour"], correctIndex: 1, explanation: "Oxygen is released when water is split in the light-dependent reactions." },
    { id: "q2", topic: "Where it happens", question: "Where does the Calvin cycle take place?", options: ["Thylakoid membrane", "Mitochondrial matrix", "Stroma", "Cell wall"], correctIndex: 2, explanation: "The Calvin cycle runs in the stroma, the fluid around the thylakoids." },
    { id: "q3", topic: "Light-dependent reactions", question: "The O₂ released in photosynthesis originally comes from:", options: ["CO₂", "Glucose", "H₂O", "RuBP"], correctIndex: 2, explanation: "Photolysis splits water (2 H₂O → 4 H⁺ + 4 e⁻ + O₂), so the oxygen comes from water." },
    { id: "q4", topic: "The Calvin cycle", question: "Which enzyme fixes CO₂ in the Calvin cycle?", options: ["ATP synthase", "RuBisCO", "Amylase", "Catalase"], correctIndex: 1, explanation: "RuBisCO attaches CO₂ to RuBP, the first step of carbon fixation." },
    { id: "q5", topic: "The Calvin cycle", question: "Which products of the light-dependent reactions power the Calvin cycle?", options: ["ATP and NADPH", "Glucose and O₂", "CO₂ and H₂O", "ADP and NADP⁺"], correctIndex: 0, explanation: "ATP supplies energy and NADPH supplies electrons to reduce 3-PGA to G3P." },
    { id: "q6", topic: "Limiting factors", question: "A plant in bright light with low CO₂ is photosynthesising slowly. What is the limiting factor?", options: ["Light intensity", "Temperature", "CO₂ concentration", "Chlorophyll"], correctIndex: 2, explanation: "Light is plentiful, so the factor in shortest supply, CO₂, limits the rate." },
    { id: "q7", topic: "Where it happens", question: "Why does chlorophyll appear green?", options: ["It absorbs green light", "It reflects green light", "It emits green light", "It stores green light"], correctIndex: 1, explanation: "Chlorophyll absorbs red and blue light and reflects green, which is what we see." },
    { id: "q8", topic: "The Calvin cycle", question: "What is the first stable product when CO₂ is fixed onto RuBP?", options: ["Glucose", "G3P", "3-PGA", "NADPH"], correctIndex: 2, explanation: "RuBisCO's product splits into two 3-phosphoglycerate (3-PGA) molecules." },
    { id: "q9", topic: "Limiting factors", question: "What happens to the rate of photosynthesis well above the optimum temperature?", options: ["It keeps rising", "It levels off", "It falls", "It is unaffected"], correctIndex: 2, explanation: "Enzymes like RuBisCO denature at high temperatures, so the rate falls." },
    { id: "q10", topic: "Light-dependent reactions", question: "What drives ATP synthase in the thylakoid membrane?", options: ["A flow of H⁺ ions", "Glucose breakdown", "CO₂ diffusion", "Heat from sunlight"], correctIndex: 0, explanation: "H⁺ pumped into the thylakoid space flows back through ATP synthase, powering ATP production." },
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
