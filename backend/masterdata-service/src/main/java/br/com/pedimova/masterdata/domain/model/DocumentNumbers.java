package br.com.pedimova.masterdata.domain.model;

import java.util.regex.Pattern;

/**
 * The check digits of CPF and CNPJ (RN17), computed as the Receita Federal does and as
 * the frontend checks them (lib/documents.ts). A document arrives as it is stored:
 * without punctuation, and with capital letters only in the first twelve characters of an
 * alphanumeric CNPJ. The customer table checks the same rule (migration V4).
 */
final class DocumentNumbers {

	private static final Pattern CPF = Pattern.compile("[0-9]{11}");

	// Twelve letters or digits, then two check digits. The letters came with
	// the alphanumeric CNPJ; the numbers issued before it keep working.
	private static final Pattern CNPJ = Pattern.compile("[0-9A-Z]{12}[0-9]{2}");

	// 111.111.111-11 has check digits that add up, but no such document exists.
	private static final Pattern ONE_DIGIT_REPEATED = Pattern.compile("([0-9])\\1*");

	private static final int[] CPF_FIRST = { 10, 9, 8, 7, 6, 5, 4, 3, 2 };

	private static final int[] CPF_SECOND = { 11, 10, 9, 8, 7, 6, 5, 4, 3, 2 };

	private static final int[] CNPJ_FIRST = { 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 };

	private static final int[] CNPJ_SECOND = { 6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 };

	private DocumentNumbers() {
	}

	static boolean isValidCpf(String document) {
		return CPF.matcher(document).matches() && !ONE_DIGIT_REPEATED.matcher(document).matches()
				&& checks(document, CPF_FIRST) && checks(document, CPF_SECOND);
	}

	static boolean isValidCnpj(String document) {
		return CNPJ.matcher(document).matches() && !ONE_DIGIT_REPEATED.matcher(document).matches()
				&& checks(document, CNPJ_FIRST) && checks(document, CNPJ_SECOND);
	}

	// The character right after the weighted ones is their check digit: the
	// sum modulo 11, where a remainder below 2 gives 0. Each character is worth
	// its code minus that of '0': the digits 0 to 9 and the letters 17 to 42.
	private static boolean checks(String document, int[] weights) {
		int sum = 0;
		for (int i = 0; i < weights.length; i++) {
			sum += (document.charAt(i) - '0') * weights[i];
		}
		int remainder = sum % 11;
		int digit = (remainder < 2) ? 0 : 11 - remainder;
		return document.charAt(weights.length) - '0' == digit;
	}

}
