import ast
import operator as op
import datetime
import re


def safe_eval(expr: str):
	"""Safely evaluate a simple arithmetic expression."""
	allowed_operators = {
		ast.Add: op.add,
		ast.Sub: op.sub,
		ast.Mult: op.mul,
		ast.Div: op.truediv,
		ast.Pow: op.pow,
		ast.Mod: op.mod,
		ast.FloorDiv: op.floordiv,
		ast.USub: op.neg,
		ast.UAdd: op.pos,
	}

	def _eval(node):
		if isinstance(node, ast.Num):
			return node.n
		if isinstance(node, ast.BinOp):
			left = _eval(node.left)
			right = _eval(node.right)
			op_type = type(node.op)
			if op_type in allowed_operators:
				return allowed_operators[op_type](left, right)
		if isinstance(node, ast.UnaryOp):
			operand = _eval(node.operand)
			op_type = type(node.op)
			if op_type in allowed_operators:
				return allowed_operators[op_type](operand)
		raise ValueError('Nieobsługiwany wyraz')

	parsed = ast.parse(expr, mode='eval')
	return _eval(parsed.body)


def main():
	imie = input("Jak masz na imię? ").strip()
	if not imie:
		imie = "użytkowniku"
	print(f"Cześć {imie}!")

	while True:
		q = input("\nZadaj krótkie pytanie (albo wpisz 'wyjdź'): ").strip()
		if not q:
			print("Proszę, wpisz krótkie pytanie.")
			continue
		q_lower = q.lower()
		if q_lower in ('wyjdź', 'exit', 'koniec', 'quit'):
			print("Do zobaczenia!")
			break

		if 'czas' in q_lower or 'godz' in q_lower:
			print("Aktualny czas:", datetime.datetime.now().strftime('%H:%M:%S'))
			continue

		if 'data' in q_lower or 'dzień' in q_lower or 'rok' in q_lower:
			print("Dzisiaj:", datetime.date.today().isoformat())
			continue

		if 'żart' in q_lower or 'zart' in q_lower:
			print("Żart: Co mówi księżyc do ziemi? — Nic, jest nieśmiały.")
			continue

		if 'jak masz na imię' in q_lower or 'twoje imię' in q_lower:
			print('Mam na imię Delta.')
			continue

		# Proste obliczenia: wyciągamy cyfry i operatory
		if re.search(r'[0-9]', q) and re.search(r'[\+\-\*\/\%\^]', q):
			# Przygotuj wyrażenie: zamień ^ na ** i usuń niebezpieczne znaki
			expr = q_lower.replace('^', '**')
			expr = re.sub(r"[^0-9\.\+\-\*\/\%\(\)\s\*\*]", '', expr)
			try:
				result = safe_eval(expr)
				print('Wynik:', result)
			except Exception:
				print('Nie mogę obliczyć tego wyrażenia.')
			continue

		print('Przykro mi, mogę odpowiadać na krótkie pytania o czasie, dacie, obliczeniach lub powiedzieć żart.')


if __name__ == '__main__':
	main()