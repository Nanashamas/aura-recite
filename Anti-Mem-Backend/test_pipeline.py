import json
from engine import evaluate_recitation, heal_split_compounds

# Define explicit mock scenarios to test your baseline system layers
test_suite = {
    "Biology Scenario (Testing Lexical Vectors)": {
        "reference": "The mitochondrial matrix contains the citric acid cycle enzymes",
        "transcribed_raw": "The mitochondrial matrix contains the critical acetylcycline enzymes",
        "mode": "semantic"
    },
    "History Scenario (Testing Semantic Synonym Acceptance)": {
        "reference": "The treaty altered the European political landscape permanently",
        "transcribed_raw": "The treaty altered the European political borders permanently",
        "mode": "semantic"
    },
    "Compound Healing Scenario (Testing Regex Split Patching)": {
        "reference": "We analyzed the complex genomic datasets across multiple generations",
        "transcribed_raw": "We analyzed the complex genomic data sets across multiple generations",
        "mode": "strict"
    }
}

def run_standalone_test():
    print("=" * 70)
    print(" RUNNING BASELINE EVALUATION ENGINE VERIFICATION")
    print("=" * 70)
    
    for test_name, data in test_suite.items():
        print(f"\n▶ Running: {test_name}")
        print(f"  [Ref]: {data['reference']}")
        print(f"  [Raw]: {data['transcribed_raw']}")
        
        # 1. Simulate the pre-tokenization string healing pass
        healed_text = heal_split_compounds(data["reference"], data["transcribed_raw"])
        if healed_text != data["transcribed_raw"]:
            print(f"  [Healed Pass]: {healed_text} ✔ (Compound Space Corrected)")
            
        # 2. Process through your exact baseline evaluation loop structure
        analysis_output = evaluate_recitation(
            reference_text=data["reference"],
            transcribed_text=healed_text,
            mode=data["mode"]
        )
        
        # 3. Print the diagnostic output structures beautifully
        print("  [Pipeline Analysis Output]:")
        for item in analysis_output:
            # Highlight non-correct words to observe match decisions closely
            status = item['status']
            flag = "⚠️" if "substituted" in status or "omitted" in status else "✔"
            print(f"    {flag} Word: '{item['word']}' ---> Status: {status}")
            
    print("\n" + "=" * 70)
    print(" TEST RUN COMPLETELY EXECUTED")
    print("=" * 70)

if __name__ == "__main__":
    run_standalone_test()