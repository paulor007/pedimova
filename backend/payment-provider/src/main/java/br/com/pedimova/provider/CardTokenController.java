package br.com.pedimova.provider;

import java.net.URI;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Exchanges a card for a token, as providers do so that no shop ever has the number. The
 * browser calls it, and only the token goes on to Pedimova. A number that is not one of
 * the test cards is refused; no number is kept, answered or written to the log.
 */
@RestController
class CardTokenController {

	static final String PATH = "/card-tokens";

	static final URI CARD_NOT_ACCEPTED = URI.create("urn:pedimova:problem:card-not-accepted");

	private static final ZoneId BRAZIL = ZoneId.of("America/Sao_Paulo");

	private static final DateTimeFormatter EXPIRY = DateTimeFormatter.ofPattern("MM/yy");

	private final JdbcClient jdbcClient;

	private final Clock clock = Clock.system(BRAZIL);

	CardTokenController(JdbcClient jdbcClient) {
		this.jdbcClient = jdbcClient;
	}

	@PostMapping(PATH)
	@ResponseStatus(HttpStatus.CREATED)
	CardToken exchange(@RequestBody Card card) {
		Optional<TestCard> known = TestCard.withNumber(card.digits());
		List<FieldProblem> problems = new ArrayList<>();
		if (known.isEmpty()) {
			problems.add(new FieldProblem("#/number", "TestCard", "only the test cards are accepted"));
		}
		if (!isInTime(card.expiry())) {
			problems.add(new FieldProblem("#/expiry", "Expiry", "must be a month from now on, as in 09/30"));
		}
		if (card.holder() == null || card.holder().isBlank() || card.holder().length() > 100) {
			problems.add(new FieldProblem("#/holder", "Holder", "must have the name on the card"));
		}
		if (!problems.isEmpty()) {
			throw notAccepted(problems);
		}
		CardToken token = new CardToken("card_" + UUID.randomUUID().toString().replace("-", ""),
				known.get().lastDigits());
		this.jdbcClient.sql("INSERT INTO card_token (token, last_digits, refusal) VALUES (?, ?, ?)")
			.params(token.token(), token.lastDigits(),
					Optional.ofNullable(known.get().refusal()).map(Enum::name).orElse(null))
			.update();
		return token;
	}

	private boolean isInTime(String expiry) {
		try {
			return expiry != null && !YearMonth.parse(expiry, EXPIRY).isBefore(YearMonth.now(this.clock));
		}
		catch (DateTimeException ex) {
			return false;
		}
	}

	private static ErrorResponseException notAccepted(List<FieldProblem> problems) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_CONTENT,
				"The card was not accepted");
		body.setType(CARD_NOT_ACCEPTED);
		body.setProperty("errors", problems);
		return new ErrorResponseException(HttpStatus.UNPROCESSABLE_CONTENT, body, null);
	}

	/**
	 * What the person typed.
	 */
	record Card(String number, String expiry, String holder) {

		String digits() {
			return (this.number != null) ? this.number.replace(" ", "") : "";
		}

		// Whoever prints it, by mistake, prints nothing of the card.
		@Override
		public String toString() {
			return "Card[...]";
		}

	}

	/** What stands for the card from here on. */
	record CardToken(String token, String lastDigits) {

	}

	/** A field that was refused, in the format of the services of Pedimova. */
	record FieldProblem(String pointer, String code, String detail) {

	}

}
