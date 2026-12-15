package br.com.pedimova.masterdata.domain.model;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/*
 * The document each kind of customer accepts (RN17), with the check digits
 * the Receita Federal defines. The same values go through the table in
 * CustomerTableTests, so that both barriers agree.
 */
class CustomerKindTests {

	@ParameterizedTest
	@ValueSource(strings = { "52998224725", "11144477735", "39053344705", "12345678909", "98765432100" })
	void acceptsTheCpfOfAPerson(String cpf) {
		assertThat(CustomerKind.PERSON.acceptsDocument(cpf)).isTrue();
	}

	// A wrong first or second check digit, one digit repeated, too short,
	// too long, punctuation and a letter.
	@ParameterizedTest
	@ValueSource(strings = { "52998224724", "52998224735", "11111111111", "00000000000", "5299822472", "529982247250",
			"529.982.247-25", "5299822472A" })
	void refusesACpfThatDoesNotCheck(String cpf) {
		assertThat(CustomerKind.PERSON.acceptsDocument(cpf)).isFalse();
	}

	// Numeric CNPJs and alphanumeric ones, which the Receita Federal issues
	// with letters in the first twelve characters.
	@ParameterizedTest
	@ValueSource(strings = { "11222333000181", "33000448000164", "00000000E08G12", "12ABC34501DE35", "AB12CD34000184" })
	void acceptsTheCnpjOfACompany(String cnpj) {
		assertThat(CustomerKind.COMPANY.acceptsDocument(cnpj)).isTrue();
	}

	// Wrong check digits, letters in lowercase or among the check digits,
	// one digit repeated, punctuation and too short.
	@ParameterizedTest
	@ValueSource(strings = { "11222333000182", "11222333000191", "00000000E08G13", "00000000e08g12", "00000000E08G1A",
			"00000000000000", "11111111111111", "11.222.333/0001-81", "1122233300018" })
	void refusesACnpjThatDoesNotCheck(String cnpj) {
		assertThat(CustomerKind.COMPANY.acceptsDocument(cnpj)).isFalse();
	}

	@ParameterizedTest
	@ValueSource(strings = { "11222333000181", "00000000E08G12" })
	void refusesTheCnpjOfAPerson(String cnpj) {
		assertThat(CustomerKind.PERSON.acceptsDocument(cnpj)).isFalse();
	}

	@ParameterizedTest
	@ValueSource(strings = { "52998224725", "11144477735" })
	void refusesTheCpfOfACompany(String cpf) {
		assertThat(CustomerKind.COMPANY.acceptsDocument(cpf)).isFalse();
	}

}
