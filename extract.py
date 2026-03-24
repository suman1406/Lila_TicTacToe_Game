import pypdf
import sys

try:
    reader = pypdf.PdfReader('d:\\Projects_External\\Lila\\Lila Backend Assignment A .pdf')
    text = ""
    for page in reader.pages:
        text += page.extract_text() + "\n"
    with open('d:\\Projects_External\\Lila\\assignment.txt', 'w', encoding='utf-8') as f:
        f.write(text)
    print("Extraction successful")
except Exception as e:
    print(f"Error: {e}")
